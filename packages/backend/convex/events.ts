import { v } from "convex/values";
import { eventOverlapsRange, normalizeEventEnd } from "domain/events";
import type { Id } from "./_generated/dataModel";
import { internalQuery, mutation, query } from "./_generated/server";
import { track } from "./model/analytics";
import { requireEventLinkSlot } from "./model/eventLinks";
import { loadListWithItems } from "./model/lists";
import { notifyProject } from "./model/notify";
import {
  requireEventAccess,
  requireListAccess,
  requireNoteAccess,
  requirePotAccess,
  requireProjectMember,
} from "./model/permissions";
import { recordProjectActivity } from "./model/projectActivity";
import { syncFromLinkedEvent, unlinkEvent } from "./model/secretSantas";

export const listByRange = query({
  args: {
    projectId: v.id("projects"),
    from: v.number(),
    to: v.number(),
  },
  handler: async (ctx, { projectId, from, to }) => {
    await requireProjectMember(ctx, projectId);
    // Bound the scan by startAt <= window end, then keep events whose end is
    // after the window start. Event ends are exclusive.
    const candidates = await ctx.db
      .query("events")
      .withIndex("by_project_start", (q) =>
        q.eq("projectId", projectId).lte("startAt", to),
      )
      .collect();
    return candidates
      .filter((event) => eventOverlapsRange(event, from, to))
      .sort((a, b) => a.startAt - b.startAt);
  },
});

/**
 * The event plus its linked list, note, expense pot and active Secret Santa —
 * each or null.
 */
export const get = query({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    // Return null rather than throwing when the event is gone: the detail
    // screen keeps this query subscribed while it navigates away after a
    // delete, and a dangling subscription re-running against the deleted row
    // would otherwise surface an "Event not found" server error on the client.
    const event = await ctx.db.get(eventId);
    if (event === null) {
      return null;
    }
    await requireProjectMember(ctx, event.projectId);
    const [linkedList, linkedNote, linkedPot, linkedSecretSantas] =
      await Promise.all([
        ctx.db
          .query("lists")
          .withIndex("by_event", (q) => q.eq("eventId", event._id))
          .first(),
        ctx.db
          .query("notes")
          .withIndex("by_event", (q) => q.eq("eventId", event._id))
          .first(),
        ctx.db
          .query("pots")
          .withIndex("by_event", (q) => q.eq("eventId", event._id))
          .first(),
        ctx.db
          .query("secretSantas")
          .withIndex("by_event", (q) => q.eq("eventId", event._id))
          .collect(),
      ]);
    const secretSanta = linkedSecretSantas.find(
      (row) => row.archivedAt === undefined,
    );
    // The pot card only needs a member count, not the full balances payload.
    let pot = null;
    if (linkedPot) {
      const members = await ctx.db
        .query("potMembers")
        .withIndex("by_pot", (q) => q.eq("potId", linkedPot._id))
        .collect();
      pot = { ...linkedPot, memberCount: members.length };
    }
    return {
      ...event,
      list: linkedList ? await loadListWithItems(ctx, linkedList) : null,
      note: linkedNote,
      pot,
      secretSanta: secretSanta
        ? { _id: secretSanta._id, name: secretSanta.name }
        : null,
    };
  },
});

export const create = mutation({
  args: {
    projectId: v.id("projects"),
    name: v.string(),
    description: v.optional(v.string()),
    startAt: v.number(),
    endAt: v.number(),
    allDay: v.boolean(),
  },
  handler: async (
    ctx,
    { projectId, name, description, startAt, endAt, allDay },
  ) => {
    const userId = await requireProjectMember(ctx, projectId);
    const trimmed = name.trim();
    if (trimmed === "") {
      throw new Error("Event name is required");
    }
    const times = { startAt, endAt: normalizeEventEnd(endAt, allDay), allDay };
    const eventId = await ctx.db.insert("events", {
      name: trimmed,
      description: (description ?? "").trim() || undefined,
      ...times,
      projectId,
      createdBy: userId,
      updatedAt: Date.now(),
    });
    await notifyProject(ctx, {
      projectId,
      actorId: userId,
      bodyKey: "event_created",
      eventTimes: times,
      bodyParams: { name: trimmed },
      target: { kind: "calendar", eventId },
    });
    await track(ctx, userId, "event_created", { projectId, allDay });
    return eventId;
  },
});

export const update = mutation({
  args: {
    eventId: v.id("events"),
    name: v.string(),
    description: v.optional(v.string()),
    startAt: v.number(),
    endAt: v.number(),
    allDay: v.boolean(),
  },
  handler: async (
    ctx,
    { eventId, name, description, startAt, endAt, allDay },
  ) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    const trimmed = name.trim();
    if (trimmed === "") {
      throw new Error("Event name is required");
    }
    // Unlike the Drizzle editEvent (which never wrote allDay — a latent bug),
    // we persist allDay so the stored flag and the times stay consistent.
    await ctx.db.patch(event._id, {
      name: trimmed,
      description: (description ?? "").trim() || undefined,
      startAt,
      endAt: normalizeEventEnd(endAt, allDay),
      allDay,
      updatedBy: userId,
      updatedAt: Date.now(),
    });
    const updated = await ctx.db.get(event._id);
    if (updated !== null) {
      await syncFromLinkedEvent(ctx, updated, userId);
    }
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

export const remove = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    // Mirror ON DELETE SET NULL for the things that point at this event:
    // unlink any linked lists and detach any attached files (they survive).
    const linkedLists = await ctx.db
      .query("lists")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    for (const list of linkedLists) {
      await ctx.db.patch(list._id, { eventId: undefined });
    }
    const attachedFiles = await ctx.db
      .query("files")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    for (const file of attachedFiles) {
      await ctx.db.patch(file._id, { eventId: undefined });
    }
    const linkedNotes = await ctx.db
      .query("notes")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    for (const note of linkedNotes) {
      await ctx.db.patch(note._id, { eventId: undefined });
    }
    const linkedPots = await ctx.db
      .query("pots")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .collect();
    for (const pot of linkedPots) {
      await ctx.db.patch(pot._id, { eventId: undefined });
    }
    await unlinkEvent(ctx, event._id);
    await ctx.db.delete(event._id);
    await track(ctx, userId, "event_deleted", { projectId: event.projectId });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

/** The default description is rendered here at creation time, so it must be
 * localized from the creator's stored `locale` — the client locale isn't
 * available to the mutation. Mirrors the apps' i18n `calendar` copy; only
 * `{name}` interpolation is supported. */
const LINKED_LIST_DESCRIPTION: Record<"ca" | "es" | "en", string> = {
  ca: "Llista per a {name}",
  es: "Lista para {name}",
  en: "List for {name}",
};

function linkedListDescription(eventName: string, locale: string | undefined) {
  const template =
    LINKED_LIST_DESCRIPTION[
      locale === "es" ? "es" : locale === "en" ? "en" : "ca"
    ];
  return template.replace("{name}", eventName);
}

/** Create a fresh list already linked to the event (ports createLinkedList). */
export const createLinkedList = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    await requireEventLinkSlot(ctx, "lists", eventId);
    const creator = await ctx.db.get(userId);
    const listId = await ctx.db.insert("lists", {
      name: event.name,
      description: linkedListDescription(event.name, creator?.locale),
      projectId: event.projectId,
      favorite: false,
      eventId: event._id,
      createdBy: userId,
      updatedAt: Date.now(),
    });
    await track(ctx, userId, "event_linked_resource_created", {
      projectId: event.projectId,
      type: "list",
    });
    await recordProjectActivity(ctx, event.projectId);
    return listId;
  },
});

/** Link an existing list (same project) to the event (ports linkEventList). */
export const linkList = mutation({
  args: { eventId: v.id("events"), listId: v.id("lists") },
  handler: async (ctx, { eventId, listId }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    const { list } = await requireListAccess(ctx, listId);
    if (list.projectId !== event.projectId) {
      throw new Error("List and event are not in the same project");
    }
    await requireEventLinkSlot(ctx, "lists", eventId, list);
    await ctx.db.patch(list._id, { eventId: event._id, updatedBy: userId });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

export const unlinkList = mutation({
  args: { eventId: v.id("events"), listId: v.id("lists") },
  handler: async (ctx, { eventId, listId }) => {
    const { event } = await requireEventAccess(ctx, eventId);
    const { list } = await requireListAccess(ctx, listId);
    if (list.eventId !== event._id) {
      throw new Error("List is not linked to the event");
    }
    await ctx.db.patch(list._id, { eventId: undefined });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

/** Create a blank note already linked to the event (mirrors createLinkedList). */
export const createLinkedNote = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    await requireEventLinkSlot(ctx, "notes", eventId);
    const noteId = await ctx.db.insert("notes", {
      name: event.name,
      contents: "",
      format: "html",
      projectId: event.projectId,
      eventId: event._id,
      createdBy: userId,
      updatedAt: Date.now(),
    });
    await track(ctx, userId, "event_linked_resource_created", {
      projectId: event.projectId,
      type: "note",
    });
    await recordProjectActivity(ctx, event.projectId);
    return noteId;
  },
});

export const linkNote = mutation({
  args: { eventId: v.id("events"), noteId: v.id("notes") },
  handler: async (ctx, { eventId, noteId }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    const { note } = await requireNoteAccess(ctx, noteId);
    if (note.projectId !== event.projectId) {
      throw new Error("Note and event are not in the same project");
    }
    await requireEventLinkSlot(ctx, "notes", eventId, note);
    await ctx.db.patch(note._id, { eventId: event._id, updatedBy: userId });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

export const unlinkNote = mutation({
  args: { eventId: v.id("events"), noteId: v.id("notes") },
  handler: async (ctx, { eventId, noteId }) => {
    const { event } = await requireEventAccess(ctx, eventId);
    const { note } = await requireNoteAccess(ctx, noteId);
    if (note.eventId !== event._id) {
      throw new Error("Note is not linked to the event");
    }
    await ctx.db.patch(note._id, { eventId: undefined });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

/**
 * Create an expense pot already linked to the event. Pass `memberIds` to choose
 * who's in it; omit it to seed with every project member (the default). A pot
 * needs at least two — expenses are inherently a group feature.
 */
export const createLinkedPot = mutation({
  args: {
    eventId: v.id("events"),
    memberIds: v.optional(v.array(v.id("users"))),
  },
  handler: async (ctx, { eventId, memberIds }) => {
    const { event, userId } = await requireEventAccess(ctx, eventId);
    await requireEventLinkSlot(ctx, "pots", eventId);

    let resolved: Id<"users">[];
    if (memberIds === undefined) {
      const members = await ctx.db
        .query("projectMembers")
        .withIndex("by_project", (q) => q.eq("projectId", event.projectId))
        .collect();
      resolved = [...new Set(members.map((m) => m.userId))];
    } else {
      // De-dupe and require every chosen member to belong to the group.
      resolved = [...new Set(memberIds)];
      for (const memberId of resolved) {
        const membership = await ctx.db
          .query("projectMembers")
          .withIndex("by_project_user", (q) =>
            q.eq("projectId", event.projectId).eq("userId", memberId),
          )
          .unique();
        if (membership === null) {
          throw new Error("Member is not in this group");
        }
      }
    }
    if (resolved.length < 2) {
      throw new Error("A pot needs at least two members");
    }

    const potId = await ctx.db.insert("pots", {
      name: event.name,
      projectId: event.projectId,
      eventId: event._id,
      createdBy: userId,
    });
    for (const memberId of resolved) {
      await ctx.db.insert("potMembers", { potId, userId: memberId });
    }
    await track(ctx, userId, "event_linked_resource_created", {
      projectId: event.projectId,
      type: "pot",
    });
    await recordProjectActivity(ctx, event.projectId);
    return potId;
  },
});

export const linkPot = mutation({
  args: { eventId: v.id("events"), potId: v.id("pots") },
  handler: async (ctx, { eventId, potId }) => {
    const { event } = await requireEventAccess(ctx, eventId);
    const { pot } = await requirePotAccess(ctx, potId);
    if (pot.projectId !== event.projectId) {
      throw new Error("Pot and event are not in the same project");
    }
    await requireEventLinkSlot(ctx, "pots", eventId, pot);
    await ctx.db.patch(pot._id, { eventId: event._id });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

export const unlinkPot = mutation({
  args: { eventId: v.id("events"), potId: v.id("pots") },
  handler: async (ctx, { eventId, potId }) => {
    const { event } = await requireEventAccess(ctx, eventId);
    const { pot } = await requirePotAccess(ctx, potId);
    if (pot.eventId !== event._id) {
      throw new Error("Pot is not linked to the event");
    }
    await ctx.db.patch(pot._id, { eventId: undefined });
    await recordProjectActivity(ctx, event.projectId);
    return null;
  },
});

/**
 * Return (lazily creating) the project's secret calendar-feed token. The token
 * gates the public `.ics` HTTP endpoint — distinct from inviteToken. Idempotent.
 */
export const getOrCreateCalendarToken = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const project = await ctx.db.get(projectId);
    if (project === null) {
      throw new Error("Project not found");
    }
    if (project.calendarToken) {
      return project.calendarToken;
    }
    const token = crypto.randomUUID().replace(/-/g, "");
    await ctx.db.patch(projectId, { calendarToken: token });
    return token;
  },
});

/**
 * Token-gated data for the `.ics` feed (internal — only the http.ts route calls
 * this, with the secret token as the gate; no session auth). Returns null for a
 * missing/mismatched token.
 */
export const exportData = internalQuery({
  args: { projectId: v.id("projects"), token: v.string() },
  handler: async (ctx, { projectId, token }) => {
    if (token === "") {
      return null;
    }
    const project = await ctx.db
      .query("projects")
      .withIndex("by_calendarToken", (q) => q.eq("calendarToken", token))
      .unique();
    if (project === null || project._id !== projectId) {
      return null;
    }

    const events = await ctx.db
      .query("events")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();

    return { calendarName: project.name, events };
  },
});

export const listLinkCandidates = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const rows = await ctx.db
      .query("lists")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();
    return rows
      .filter((row) => row.eventId === undefined)
      .map((row) => ({ _id: row._id, name: row.name }));
  },
});

export const noteLinkCandidates = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const rows = await ctx.db
      .query("notes")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();
    return rows
      .filter((row) => row.eventId === undefined)
      .map((row) => ({ _id: row._id, name: row.name }));
  },
});

export const potLinkCandidates = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const rows = await ctx.db
      .query("pots")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();
    return rows
      .filter((row) => row.eventId === undefined && row.settledAt === undefined)
      .map((row) => ({ _id: row._id, name: row.name }));
  },
});

/** Audit before changing legacy detail reads from first() to unique(). */
export const auditLinkDuplicates = internalQuery({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    const conflicts: {
      kind: "lists" | "notes" | "pots";
      eventId: Id<"events">;
      resourceIds: string[];
    }[] = [];
    for (const kind of ["lists", "notes", "pots"] as const) {
      const rows = await ctx.db
        .query(kind)
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .collect();
      const byEvent = new Map<Id<"events">, string[]>();
      for (const row of rows) {
        if (row.eventId)
          byEvent.set(row.eventId, [
            ...(byEvent.get(row.eventId) ?? []),
            row._id,
          ]);
      }
      for (const [eventId, resourceIds] of byEvent) {
        if (resourceIds.length > 1)
          conflicts.push({ kind, eventId, resourceIds });
      }
    }
    return conflicts;
  },
});
