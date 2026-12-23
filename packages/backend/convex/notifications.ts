import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, type QueryCtx, query } from "./_generated/server";
import { requireUserId } from "./model/auth";
import { notificationPath, targetItem } from "./model/notificationTarget";
import { requireProjectMember } from "./model/permissions";

async function destination(ctx: QueryCtx, row: Doc<"notifications">) {
  const { target, projectId, section } = row;
  const fallback = { kind: "path" as const, path: `/${projectId}/${section}` };
  switch (target.kind) {
    case "calendar": {
      const event = await ctx.db.get(target.eventId);
      return event?.projectId === projectId
        ? {
            kind: "calendar" as const,
            startAt: event.startAt,
            allDay: event.allDay,
          }
        : fallback;
    }
    case "lists": {
      const list = await ctx.db.get(target.listId);
      if (list?.projectId !== projectId) return fallback;
      break;
    }
    case "templates": {
      const template = await ctx.db.get(target.templateId);
      if (template?.projectId !== projectId) return fallback;
      break;
    }
    case "notes": {
      const note = await ctx.db.get(target.noteId);
      if (note?.projectId !== projectId) return fallback;
      break;
    }
    case "expenses": {
      const pot = await ctx.db.get(target.potId);
      if (pot?.projectId !== projectId) return fallback;
      break;
    }
    // These notifications open the section containing the affected row.
    case "secretSanta":
    case "files":
    case "members":
      break;
  }
  return { kind: "path" as const, path: notificationPath(projectId, target) };
}

/** Identify the exact row for notifications within a section or parent item. */
async function describeDetail(ctx: QueryCtx, row: Doc<"notifications">) {
  const { target, projectId, userId, _id: id } = row;
  switch (target.kind) {
    case "files": {
      if (!target.fileId) return null;
      const file = await ctx.db.get(target.fileId);
      return {
        id,
        itemId: target.fileId,
        reason: "file" as const,
        gone: file?.projectId !== projectId,
      };
    }
    case "lists": {
      if (!target.task) return null;
      const { itemId, reason, dueAt } = target.task;
      const task = await ctx.db.get(itemId);
      return {
        id,
        itemId,
        parentId: target.listId,
        reason,
        gone:
          task?.listId !== target.listId ||
          task.assigneeId !== userId ||
          task.completed ||
          (reason === "due" && task.dueAt !== dueAt),
      };
    }
    case "expenses": {
      if (!target.spendingId) return null;
      const spending = await ctx.db.get(target.spendingId);
      return {
        id,
        itemId: target.spendingId,
        parentId: target.potId,
        reason: "spending" as const,
        gone:
          spending?.potId !== target.potId || spending.projectId !== projectId,
      };
    }
    case "secretSanta": {
      const exchange = await ctx.db.get(target.secretSantaId);
      const participant = await ctx.db
        .query("secretSantaParticipants")
        .withIndex("by_secretSanta_user", (q) =>
          q.eq("secretSantaId", target.secretSantaId).eq("userId", userId),
        )
        .unique();
      return {
        id,
        itemId: target.secretSantaId,
        reason:
          target.reason ??
          (participant?.assignedTo ? ("drawn" as const) : ("invited" as const)),
        gone:
          exchange?.projectId !== projectId ||
          exchange.archivedAt !== undefined ||
          !participant,
      };
    }
    default:
      return null;
  }
}

type TargetItem = NonNullable<ReturnType<typeof targetItem>>;
type ItemReceipts = TargetItem & { ids: Id<"notifications">[] };

/**
 * One item's unread receipts. `gone` marks a deleted or moved item, which has
 * no screen left to read it on; clients clear those from the section page.
 */
async function describeItem(
  ctx: QueryCtx,
  projectId: Id<"projects">,
  { kind, id, ids }: ItemReceipts,
) {
  const doc = await ctx.db.get(id);
  const present = doc !== null && doc.projectId === projectId;
  return {
    kind,
    id,
    ids,
    count: ids.length,
    gone: !present,
    // Calendar badges point at events outside the visible month too.
    event:
      kind === "calendar" && present && "startAt" in doc
        ? {
            name: doc.name,
            startAt: doc.startAt,
            endAt: doc.endAt,
            allDay: doc.allDay,
          }
        : undefined,
  };
}

/** One subscription powers the groups list, every section badge and item dots. */
export const unread = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const memberships = await ctx.db
      .query("projectMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const projects = new Set(memberships.map((m) => m.projectId));
    const receipts = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
    const groups = new Map<
      string,
      {
        latest: Doc<"notifications">;
        ids: Id<"notifications">[];
        items: Map<string, ItemReceipts>;
        rows: Doc<"notifications">[];
      }
    >();
    for (const row of receipts) {
      if (!projects.has(row.projectId)) continue;
      const key = `${row.projectId}/${row.section}`;
      let group = groups.get(key);
      if (!group) {
        group = { latest: row, ids: [], items: new Map(), rows: [] };
        groups.set(key, group);
      }
      group.ids.push(row._id);
      group.rows.push(row);
      const item = targetItem(row.target);
      if (!item) continue;
      const receiptsForItem = group.items.get(item.id);
      if (receiptsForItem) receiptsForItem.ids.push(row._id);
      else group.items.set(item.id, { ...item, ids: [row._id] });
    }
    return Promise.all(
      [...groups.values()].map(async ({ latest, ids, items, rows }) => {
        const details = (
          await Promise.all(rows.map((row) => describeDetail(ctx, row)))
        ).filter((entry) => entry !== null);
        return {
          projectId: latest.projectId,
          section: latest.section,
          ids,
          count: ids.length,
          latestId: latest._id,
          ...(details.length ? { details } : {}),
          destination: await destination(ctx, latest),
          // Newest first, like `ids`. Older clients ignore this field.
          targets: await Promise.all(
            [...items.values()].map((item) =>
              describeItem(ctx, latest.projectId, item),
            ),
          ),
        };
      }),
    );
  },
});

/** Delete only the receipts actually observed, preserving updates arriving during a visit. */
export const markRead = mutation({
  args: { projectId: v.id("projects"), ids: v.array(v.id("notifications")) },
  handler: async (ctx, { projectId, ids }) => {
    const userId = await requireProjectMember(ctx, projectId);
    for (const id of new Set(ids)) {
      const receipt = await ctx.db.get(id);
      if (!receipt) continue;
      if (receipt.userId !== userId || receipt.projectId !== projectId) {
        throw new Error("Notification does not belong to this user and group");
      }
      await ctx.db.delete(id);
    }
  },
});
