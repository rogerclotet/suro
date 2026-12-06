import { ConvexError, v } from "convex/values";
import { settlementProposalsMatch } from "domain/expenses";
import type { Doc, Id } from "./_generated/dataModel";
import {
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { track } from "./model/analytics";
import {
  findExpenseOperation,
  recordExpenseOperation,
} from "./model/expenseOperations";
import {
  calculateBalances,
  generateProposals,
  totalSpent,
} from "./model/expenses";
import { notifyProject, notifyUsers } from "./model/notify";
import { requirePotAccess, requireProjectMember } from "./model/permissions";
import { recordProjectActivity } from "./model/projectActivity";

/** The user fields the expenses UI needs (name + avatar). */
function publicUser(user: Doc<"users"> | null) {
  return {
    _id: user?._id ?? null,
    name: user?.name ?? null,
    image: user?.customImage ?? user?.image ?? null,
    avatarColor: user?.avatarColor ?? null,
  };
}

type DbCtx = QueryCtx | MutationCtx;

/** The user ids belonging to a pot. */
async function potMemberIds(ctx: DbCtx, potId: Id<"pots">) {
  const members = await ctx.db
    .query("potMembers")
    .withIndex("by_pot", (q) => q.eq("potId", potId))
    .collect();
  return members.map((m) => m.userId);
}

/** The user ids belonging to a project. */
async function projectMemberIds(ctx: DbCtx, projectId: Id<"projects">) {
  const members = await ctx.db
    .query("projectMembers")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .collect();
  return members.map((m) => m.userId);
}

/** The solo user's implicit expense pot, if one exists. */
async function findSoloPot(ctx: DbCtx, projectId: Id<"projects">) {
  const memberIds = await projectMemberIds(ctx, projectId);
  if (memberIds.length !== 1) {
    return null;
  }
  const soloUserId = memberIds[0];
  const pots = await ctx.db
    .query("pots")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .collect();
  // Prefer the active solo pot with the most spendings; fall back to any solo pot.
  let best: { pot: Doc<"pots">; count: number } | null = null;
  for (const pot of pots) {
    const ids = await potMemberIds(ctx, pot._id);
    if (ids.length !== 1 || ids[0] !== soloUserId) {
      continue;
    }
    const count = (
      await ctx.db
        .query("spendings")
        .withIndex("by_pot", (q) => q.eq("potId", pot._id))
        .collect()
    ).length;
    if (
      best === null ||
      count > best.count ||
      (count === best.count &&
        (pot.createdAt ?? pot._creationTime) >
          (best.pot.createdAt ?? best.pot._creationTime))
    ) {
      best = { pot, count };
    }
  }
  return best?.pot ?? null;
}

/** All project pots, active first then settled, each with its members. */
export const listPots = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const pots = await ctx.db
      .query("pots")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();

    const withMembers = await Promise.all(
      pots.map(async (pot) => {
        const ids = await potMemberIds(ctx, pot._id);
        const users = await Promise.all(ids.map((id) => ctx.db.get(id)));
        return { ...pot, members: users.map(publicUser) };
      }),
    );

    // Active pots first (newest first), then settled (most recently settled).
    return withMembers.sort((a, b) => {
      if (!a.settledAt && b.settledAt) {
        return -1;
      }
      if (a.settledAt && !b.settledAt) {
        return 1;
      }
      if (a.settledAt && b.settledAt) {
        return b.settledAt - a.settledAt;
      }
      // `createdAt` is set only for migrated pots; native ones fall back to
      // `_creationTime` (which equals their creation time).
      return (
        (b.createdAt ?? b._creationTime) - (a.createdAt ?? a._creationTime)
      );
    });
  },
});

/**
 * The mobile/web expenses overview: every active pot plus a page of the most
 * recently settled ones. Settled pots pile up once a trip is over, so we trim
 * the payload with `settledLimit` and grow it behind "show more" — mirrors the
 * lists overview (`lists.ts:overviewByProject`). `listPots` stays the full list
 * for pickers that need every pot.
 */
export const listPotsOverview = query({
  args: { projectId: v.id("projects"), settledLimit: v.number() },
  handler: async (ctx, { projectId, settledLimit }) => {
    await requireProjectMember(ctx, projectId);
    const pots = await ctx.db
      .query("pots")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();

    // `createdAt` is set only for migrated pots; native ones fall back to
    // `_creationTime` (which equals their creation time).
    const active = pots
      .filter((pot) => !pot.settledAt)
      .sort(
        (a, b) =>
          (b.createdAt ?? b._creationTime) - (a.createdAt ?? a._creationTime),
      );
    const settled = pots
      .filter(
        (pot): pot is typeof pot & { settledAt: number } => !!pot.settledAt,
      )
      .sort((a, b) => b.settledAt - a.settledAt);

    const limit = Math.max(0, Math.floor(settledLimit));
    const settledPage = settled.slice(0, limit);

    // Enrich only the pots we return — settled pots beyond the page never load.
    const withMembers = async (pot: Doc<"pots">) => {
      const ids = await potMemberIds(ctx, pot._id);
      const users = await Promise.all(ids.map((id) => ctx.db.get(id)));
      const spendings = await ctx.db
        .query("spendings")
        .withIndex("by_pot", (q) => q.eq("potId", pot._id))
        .collect();
      return {
        ...pot,
        members: users.map(publicUser),
        totalSpent: totalSpent(spendings),
      };
    };

    return {
      active: await Promise.all(active.map(withMembers)),
      settled: await Promise.all(settledPage.map(withMembers)),
      hasMoreSettled: settled.length > limit,
    };
  },
});

/**
 * A pot with its members, spendings (newest first, enriched with payer/payee
 * names), per-member balances, and the suggested settle-up payments.
 */
export const getPot = query({
  args: { potId: v.id("pots") },
  handler: async (ctx, { potId }) => {
    // Return null rather than throwing when the pot is gone (see notes.get):
    // the detail screen stays subscribed while it navigates away after a
    // delete, and re-running against the deleted row would otherwise surface a
    // "Pot not found" server error on the client.
    const pot = await ctx.db.get(potId);
    if (pot === null) {
      return null;
    }
    await requireProjectMember(ctx, pot.projectId);

    const memberIds = await potMemberIds(ctx, potId);
    const memberDocs = await Promise.all(memberIds.map((id) => ctx.db.get(id)));
    const members = memberDocs.map(publicUser);
    const nameById = new Map(
      memberDocs.filter((u) => u !== null).map((u) => [u._id, u.name ?? null]),
    );

    // Newest first by effective creation time: migrated spendings carry the
    // source `createdAt`; native ones fall back to `_creationTime`.
    const spendingDocs = (
      await ctx.db
        .query("spendings")
        .withIndex("by_pot", (q) => q.eq("potId", potId))
        .collect()
    ).sort(
      (a, b) =>
        (b.createdAt ?? b._creationTime) - (a.createdAt ?? a._creationTime),
    );
    const spendings = spendingDocs.map((s) => ({
      ...s,
      fromName: s.from ? (nameById.get(s.from) ?? null) : null,
      toName: s.to ? (nameById.get(s.to) ?? null) : null,
    }));

    const balanceMap = calculateBalances(memberIds, spendingDocs);
    const balances = members
      .filter((m) => m._id !== null)
      .map((m) => ({
        user: m,
        amount: balanceMap.get(m._id as Id<"users">) ?? 0,
      }));

    const settlements = generateProposals(balanceMap).map((p) => ({
      ...p,
      fromName: nameById.get(p.from) ?? null,
      toName: nameById.get(p.to) ?? null,
    }));

    return { ...pot, members, spendings, balances, settlements };
  },
});

/**
 * The signed-in member's position across the group's open shared pots, for
 * Home's balance line: what they owe and are owed, and in how many pots. Pots
 * they aren't in and one-member pots (the solo tracker) can't owe anything,
 * so they're left out of `openPots` too.
 */
export const myBalance = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    const userId = await requireProjectMember(ctx, projectId);
    const pots = await ctx.db
      .query("pots")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();
    const position = {
      owe: 0,
      owed: 0,
      owingPots: 0,
      owedPots: 0,
      openPots: 0,
    };
    for (const pot of pots) {
      if (pot.settledAt !== undefined) continue;
      const memberIds = await potMemberIds(ctx, pot._id);
      if (memberIds.length < 2 || !memberIds.includes(userId)) continue;
      position.openPots += 1;
      const spendings = await ctx.db
        .query("spendings")
        .withIndex("by_pot", (q) => q.eq("potId", pot._id))
        .collect();
      const balance = calculateBalances(memberIds, spendings).get(userId) ?? 0;
      if (balance < 0) {
        position.owe -= balance;
        position.owingPots += 1;
      } else if (balance > 0) {
        position.owed += balance;
        position.owedPots += 1;
      }
    }
    return position;
  },
});

/**
 * Solo-group expense tracker: the implicit pot's spendings, newest first.
 * Returns null when the project has more than one member.
 */
export const getSoloExpenses = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    await requireProjectMember(ctx, projectId);
    const memberIds = await projectMemberIds(ctx, projectId);
    if (memberIds.length !== 1) {
      return null;
    }
    const soloUserId = memberIds[0];
    if (soloUserId === undefined) {
      return null;
    }
    const pot = await findSoloPot(ctx, projectId);
    if (pot === null) {
      return { potId: null, memberId: soloUserId, spendings: [] };
    }

    const spendingDocs = (
      await ctx.db
        .query("spendings")
        .withIndex("by_pot", (q) => q.eq("potId", pot._id))
        .collect()
    ).sort(
      (a, b) =>
        (b.createdAt ?? b._creationTime) - (a.createdAt ?? a._creationTime),
    );

    return {
      potId: pot._id,
      memberId: soloUserId,
      spendings: spendingDocs.map((s) => ({
        ...s,
        fromName: null,
        toName: null,
      })),
    };
  },
});

/** Create the implicit solo expense pot when a single-user group opens Expenses. */
export const ensureSoloPot = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, { projectId }) => {
    const userId = await requireProjectMember(ctx, projectId);
    const memberIds = await projectMemberIds(ctx, projectId);
    if (memberIds.length !== 1) {
      throw new Error(
        "Solo expenses are only available for single-user groups",
      );
    }

    const soloUserId = memberIds[0];
    if (soloUserId === undefined) {
      throw new Error(
        "Solo expenses are only available for single-user groups",
      );
    }

    const existing = await findSoloPot(ctx, projectId);
    if (existing !== null) {
      return existing._id;
    }

    const potId = await ctx.db.insert("pots", {
      name: "Expenses",
      projectId,
      createdBy: userId,
    });
    await ctx.db.insert("potMembers", { potId, userId: soloUserId });
    await track(ctx, userId, "pot_created", {
      projectId,
      memberCount: 1,
      solo: true,
    });
    return potId;
  },
});

export const createPot = mutation({
  args: {
    operationId: v.optional(v.string()),
    projectId: v.id("projects"),
    name: v.string(),
    memberIds: v.array(v.id("users")),
  },
  handler: async (ctx, { projectId, name, memberIds, operationId }) => {
    const userId = await requireProjectMember(ctx, projectId);
    const request = JSON.stringify(["createPot", projectId, name, memberIds]);
    const receipt = await findExpenseOperation(
      ctx,
      userId,
      operationId,
      request,
    );
    if (receipt?.result.kind === "pot") return receipt.result.id;
    const trimmed = name.trim();
    if (trimmed === "") {
      throw new Error("Pot name is required");
    }
    // De-dupe and require at least two members, all of them in the project.
    const unique = [...new Set(memberIds)];
    const projectMembers = await projectMemberIds(ctx, projectId);
    const minMembers = projectMembers.length === 1 ? 1 : 2;
    if (unique.length < minMembers) {
      throw new Error(
        minMembers === 1
          ? "A pot needs at least one member"
          : "A pot needs at least two members",
      );
    }
    for (const memberId of unique) {
      const membership = await ctx.db
        .query("projectMembers")
        .withIndex("by_project_user", (q) =>
          q.eq("projectId", projectId).eq("userId", memberId),
        )
        .unique();
      if (membership === null) {
        throw new Error("Member is not in this group");
      }
    }

    const potId = await ctx.db.insert("pots", {
      name: trimmed,
      projectId,
      createdBy: userId,
    });
    for (const memberId of unique) {
      await ctx.db.insert("potMembers", { potId, userId: memberId });
    }
    await notifyProject(ctx, {
      projectId,
      actorId: userId,
      bodyKey: "pot_created",
      bodyParams: { name: trimmed },
      target: { kind: "expenses", potId },
    });
    await track(ctx, userId, "pot_created", {
      projectId,
      memberCount: unique.length,
    });
    await recordExpenseOperation(ctx, userId, operationId, request, {
      kind: "pot",
      id: potId,
    });
    return potId;
  },
});

/**
 * Delete a pot, but only when it's settled or not-yet-started (no spendings) —
 * an in-progress pot keeps its recorded expenses. Any project member may delete
 * (matches event/list removal). Cascades its members and any settle-up rows.
 */
export const deletePot = mutation({
  args: { potId: v.id("pots") },
  handler: async (ctx, { potId }) => {
    const { pot, userId } = await requirePotAccess(ctx, potId);
    const spendings = await ctx.db
      .query("spendings")
      .withIndex("by_pot", (q) => q.eq("potId", potId))
      .collect();
    const deletable = pot.settledAt !== undefined || spendings.length === 0;
    if (!deletable) {
      throw new Error("Only settled or not-yet-started pots can be deleted");
    }
    // Manual cascade (Convex has no FK cascade) — mirrors projects.remove.
    const members = await ctx.db
      .query("potMembers")
      .withIndex("by_pot", (q) => q.eq("potId", potId))
      .collect();
    for (const member of members) {
      await ctx.db.delete(member._id);
    }
    for (const spending of spendings) {
      await ctx.db.delete(spending._id);
    }
    await ctx.db.delete(potId);
    await track(ctx, userId, "pot_deleted", { projectId: pot.projectId });
    await recordProjectActivity(ctx, pot.projectId);
    return null;
  },
});

export const createSpending = mutation({
  args: {
    operationId: v.optional(v.string()),
    potId: v.id("pots"),
    amount: v.number(),
    description: v.optional(v.string()),
    from: v.id("users"),
    // Omit `to` to split equally among all pot members.
    to: v.optional(v.id("users")),
  },
  handler: async (
    ctx,
    { potId, amount, description, from, to, operationId },
  ) => {
    const { pot, userId } = await requirePotAccess(ctx, potId);
    const request = JSON.stringify([
      "createSpending",
      potId,
      amount,
      description,
      from,
      to,
    ]);
    const receipt = await findExpenseOperation(
      ctx,
      userId,
      operationId,
      request,
    );
    if (receipt?.result.kind === "spending") return receipt.result.id;
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error("Amount must be a positive number");
    }
    const memberIds = await potMemberIds(ctx, potId);
    if (!memberIds.includes(from)) {
      throw new Error("Payer is not in this pot");
    }
    if (to !== undefined) {
      if (!memberIds.includes(to)) {
        throw new Error("Recipient is not in this pot");
      }
      if (to === from) {
        throw new Error("Payer and recipient must differ");
      }
    }

    const spendingId = await ctx.db.insert("spendings", {
      amount,
      currency: "EUR",
      description: description?.trim() || undefined,
      from,
      to,
      projectId: pot.projectId,
      potId,
      createdBy: userId,
    });
    // Adding a spending reopens a settled pot (mirrors the PWA).
    if (pot.settledAt !== undefined) {
      await ctx.db.patch(pot._id, { settledAt: undefined });
    }
    const cleanDescription = description?.trim();
    const balanceChanges = calculateBalances(memberIds, [{ amount, from, to }]);
    await notifyUsers(ctx, {
      projectId: pot.projectId,
      userIds: memberIds.filter(
        (id) => id !== userId && balanceChanges.get(id) !== 0,
      ),
      bodyKey: cleanDescription
        ? "spending_created_with_description"
        : "spending_created",
      bodyParams: cleanDescription
        ? { amount: (amount / 100).toFixed(2), description: cleanDescription }
        : { amount: (amount / 100).toFixed(2) },
      target: { kind: "expenses", potId, spendingId },
    });
    await track(ctx, userId, "spending_created", {
      projectId: pot.projectId,
      split: to === undefined ? "equal" : "single",
    });
    await recordExpenseOperation(ctx, userId, operationId, request, {
      kind: "spending",
      id: spendingId,
    });
    return spendingId;
  },
});

const paymentValidator = v.object({
  from: v.id("users"),
  to: v.id("users"),
  amount: v.number(),
});

export const settlePayments = mutation({
  args: {
    operationId: v.optional(v.string()),
    reviewedPayments: v.optional(v.array(paymentValidator)),
    potId: v.id("pots"),
    payments: v.array(paymentValidator),
  },
  handler: async (ctx, { potId, payments, reviewedPayments, operationId }) => {
    const { pot, userId } = await requirePotAccess(ctx, potId);
    const tuples = (values: typeof payments) =>
      values.map((p) => [p.from, p.to, p.amount]);
    const request = JSON.stringify([
      "settlePayments",
      potId,
      tuples(payments),
      reviewedPayments && tuples(reviewedPayments),
    ]);
    const receipt = await findExpenseOperation(
      ctx,
      userId,
      operationId,
      request,
    );
    if (receipt?.result.kind === "settlement") return null;
    const memberIds = await potMemberIds(ctx, potId);
    const spendings = await ctx.db
      .query("spendings")
      .withIndex("by_pot", (q) => q.eq("potId", potId))
      .collect();
    if (reviewedPayments !== undefined) {
      const current = generateProposals(
        calculateBalances(memberIds, spendings),
      );
      const selectedKeys = payments.map((p) =>
        JSON.stringify([p.from, p.to, p.amount]),
      );
      if (
        !settlementProposalsMatch(reviewedPayments, current) ||
        new Set(selectedKeys).size !== selectedKeys.length ||
        payments.some(
          (p) =>
            !current.some(
              (c) =>
                c.from === p.from && c.to === p.to && c.amount === p.amount,
            ),
        )
      ) {
        throw new ConvexError({ code: "SETTLEMENT_CHANGED" });
      }
    }

    for (const payment of payments) {
      if (!Number.isInteger(payment.amount) || payment.amount <= 0) {
        throw new Error("Settlement amount must be positive");
      }
      if (
        !memberIds.includes(payment.from) ||
        !memberIds.includes(payment.to)
      ) {
        throw new Error("Settlement involves a non-member");
      }
      await ctx.db.insert("spendings", {
        amount: payment.amount,
        currency: "EUR",
        description: "Settle up",
        from: payment.from,
        to: payment.to,
        projectId: pot.projectId,
        potId,
        createdBy: userId,
      });
    }
    const balances = calculateBalances(memberIds, [...spendings, ...payments]);
    await ctx.db.patch(pot._id, {
      settledAt: [...balances.values()].every((amount) => amount === 0)
        ? Date.now()
        : undefined,
    });
    await track(ctx, userId, "payments_settled", {
      projectId: pot.projectId,
      paymentCount: payments.length,
    });
    await recordProjectActivity(ctx, pot.projectId);
    await recordExpenseOperation(ctx, userId, operationId, request, {
      kind: "settlement",
    });
    return null;
  },
});
