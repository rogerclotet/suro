import { v } from "convex/values";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import { requireUserId } from "./model/auth";

/**
 * Register (or re-point) the calling device's Expo push token. Deduped by the
 * token string: if the same device later signs in as a different user, the row
 * is reassigned instead of duplicated.
 */
export const register = mutation({
  args: {
    token: v.string(),
    platform: v.optional(v.string()),
    timeZone: v.optional(v.string()),
  },
  handler: async (ctx, { token, platform, timeZone }) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db
      .query("pushTokens")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (existing) {
      if (
        existing.userId !== userId ||
        existing.platform !== platform ||
        existing.timeZone !== timeZone
      ) {
        await ctx.db.patch(existing._id, { userId, platform, timeZone });
      }
      return null;
    }
    await ctx.db.insert("pushTokens", { userId, token, platform, timeZone });
    return null;
  },
});

/**
 * Drop the calling device's token (on sign-out). Called while still
 * authenticated, so it only removes a row the caller owns.
 */
export const unregister = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const userId = await requireUserId(ctx);
    const existing = await ctx.db
      .query("pushTokens")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (existing && existing.userId === userId) {
      await ctx.db.delete(existing._id);
    }
    return null;
  },
});

export type Recipient = { token: string; locale: string; timeZone?: string };

/**
 * The project's name plus the push tokens of every member EXCEPT the actor, each
 * paired with that member's locale (for server-side copy localization).
 */
export const recipientsForProject = internalQuery({
  args: { projectId: v.id("projects"), actorId: v.id("users") },
  handler: async (ctx, { projectId, actorId }) => {
    const project = await ctx.db.get(projectId);
    const memberships = await ctx.db
      .query("projectMembers")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .collect();
    const recipients: Recipient[] = [];
    for (const membership of memberships) {
      if (membership.userId === actorId) {
        continue;
      }
      const user = await ctx.db.get(membership.userId);
      const locale = user?.locale ?? "ca";
      const tokens = await ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", membership.userId))
        .collect();
      for (const { token, timeZone } of tokens) {
        recipients.push({ token, locale, timeZone });
      }
    }
    return { projectName: project?.name ?? "", recipients };
  },
});

/**
 * The project's name plus the push tokens of the given users (deduped), each
 * paired with that user's locale. Unlike `recipientsForProject` there's no actor
 * exclusion — the caller decides who to notify (e.g. a task's assignee).
 */
export const recipientsForUsers = internalQuery({
  args: { userIds: v.array(v.id("users")), projectId: v.id("projects") },
  handler: async (ctx, { userIds, projectId }) => {
    const project = await ctx.db.get(projectId);
    const recipients: Recipient[] = [];
    for (const userId of [...new Set(userIds)]) {
      const membership = await ctx.db
        .query("projectMembers")
        .withIndex("by_project_user", (q) =>
          q.eq("projectId", projectId).eq("userId", userId),
        )
        .unique();
      if (!membership) continue;
      const user = await ctx.db.get(userId);
      const locale = user?.locale ?? "ca";
      const tokens = await ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect();
      for (const { token, timeZone } of tokens) {
        recipients.push({ token, locale, timeZone });
      }
    }
    return { projectName: project?.name ?? "", recipients };
  },
});

export const pruneTokens = internalMutation({
  args: { tokens: v.array(v.string()) },
  handler: async (ctx, { tokens }) => {
    for (const token of tokens) {
      const row = await ctx.db
        .query("pushTokens")
        .withIndex("by_token", (q) => q.eq("token", token))
        .unique();
      if (row) {
        await ctx.db.delete(row._id);
      }
    }
    return null;
  },
});
