import type { EventTimes } from "domain/events";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  type NotificationTarget,
  notificationPath,
  sectionForTarget,
} from "./notificationTarget";
import { recordProjectActivity } from "./projectActivity";

type Activity = {
  projectId: Id<"projects">;
  bodyKey: string;
  eventTimes?: EventTimes;
  pushTarget?: NotificationTarget;
  bodyParams: Record<string, string>;
  target: NotificationTarget;
};

/** Persist unread state in the same transaction that schedules the existing push. */
export async function notifyUsers(
  ctx: MutationCtx,
  activity: Activity & { userIds: Id<"users">[] },
) {
  const { projectId, target, bodyKey, bodyParams } = activity;
  const project = await ctx.db.get(projectId);
  if (!project) return;
  const userIds: Id<"users">[] = [];
  for (const userId of new Set(activity.userIds)) {
    const membership = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", projectId).eq("userId", userId),
      )
      .unique();
    if (!membership) continue;
    userIds.push(userId);
    if (target.kind !== "members") {
      await ctx.db.insert("notifications", {
        userId,
        projectId,
        section: sectionForTarget(target),
        target,
      });
    }
  }
  await recordProjectActivity(ctx, projectId);
  if (userIds.length) {
    await ctx.scheduler.runAfter(0, internal.push.sendToUsers, {
      userIds,
      projectId,
      bodyKey,
      bodyParams,
      eventTimes: activity.eventTimes,
      path: notificationPath(projectId, activity.pushTarget ?? target),
    });
  }
}

export async function notifyProject(
  ctx: MutationCtx,
  activity: Activity & { actorId: Id<"users"> },
) {
  const members = await ctx.db
    .query("projectMembers")
    .withIndex("by_project", (q) => q.eq("projectId", activity.projectId))
    .collect();
  const actor =
    activity.target.kind === "lists" || activity.target.kind === "notes"
      ? (await ctx.db.get(activity.actorId))?.name?.trim()
      : undefined;
  await notifyUsers(ctx, {
    ...activity,
    bodyParams: actor ? { ...activity.bodyParams, actor } : activity.bodyParams,
    userIds: members
      .filter((member) => member.userId !== activity.actorId)
      .map((member) => member.userId),
  });
}

export function taskPushParams(
  name: string,
  listName: string,
  { dueAt, dueAllDay }: { dueAt?: number; dueAllDay?: boolean },
): Record<string, string> {
  return {
    name,
    listName,
    ...(dueAt === undefined
      ? {}
      : { dueAt: String(dueAt), dueAllDay: String(!!dueAllDay) }),
  };
}
