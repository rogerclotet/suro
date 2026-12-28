"use client";

import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { notificationDetails, unreadItemCount } from "domain/notifications";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";
import type { NotificationSection, UnreadSection } from "@/lib/notifications";

const NONE: readonly UnreadSection[] = [];

/**
 * The signed-in user's unread receipts across groups. Convex shares one
 * subscription between every caller.
 */
export function useUnreadNotifications(): readonly UnreadSection[] {
  const { isAuthenticated } = useConvexAuth();
  return (
    useQuery(api.notifications.unread, isAuthenticated ? {} : "skip") ?? NONE
  );
}

/** Unread receipts about one list, template, event, pot or note. */
export function useUnreadItemCount(
  projectId: string,
  id: string,
  directOnly = false,
) {
  return unreadItemCount(useUnreadNotifications(), projectId, id, directOnly);
}

export function useNotificationDetails(
  projectId: string,
  section: NotificationSection,
) {
  return notificationDetails(useUnreadNotifications(), projectId, section);
}

export function useMarkNotificationsSeen(projectId: string, silent = false) {
  const update = useMutation(api.notifications.markRead);
  const t = useTranslations("notifications");
  return useCallback(
    async (ids: Id<"notifications">[]) => {
      if (!ids.length) return;
      try {
        await update({ projectId: projectId as Id<"projects">, ids });
      } catch (error) {
        console.error("[notifications] markRead failed", error);
        if (!silent) toast.error(t("seenFailed"));
      }
    },
    [projectId, t, update, silent],
  );
}

export function useTaskNotification(projectId: string, itemId: string) {
  const entries = useNotificationDetails(projectId, "lists").filter(
    (entry) => entry.itemId === itemId,
  );
  const markSeen = useMarkNotificationsSeen(projectId);
  const t = useTranslations("notifications");
  const labels = [
    ...(entries.some((entry) => entry.reason === "assigned")
      ? [t("taskAssigned")]
      : []),
    ...(entries.some((entry) => entry.reason === "due") ? [t("taskDue")] : []),
  ];
  return {
    labels,
    markSeen: () => void markSeen(entries.map((entry) => entry.id)),
  };
}
