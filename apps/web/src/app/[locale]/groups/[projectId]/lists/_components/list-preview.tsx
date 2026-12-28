"use client";

import { eventLocalStart } from "domain/events";
import { CalendarFold } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { List, ListPreviewData } from "@/app/_data/list";
import { Skeleton } from "@/components/ui/skeleton";
import { UnreadDot } from "@/components/unread-badge";
import { Link } from "@/i18n/navigation";
import { eventTimes } from "@/lib/event-day";
import {
  useNotificationDetails,
  useUnreadItemCount,
} from "@/lib/queries/use-notifications";
import { cn } from "@/lib/utils";
import ProgressRing from "./progress-ring";

/**
 * One row of the lists overview, mirroring the mobile row: name (muted once
 * everything is done) with an optional one-line description, and the
 * completion ring trailing.
 */
export default function ListPreview({ list }: { list: List }) {
  return (
    <ListPreviewRow
      list={{
        ...list,
        total: list.items.length,
        done: list.items.filter((item) => item.completed).length,
      }}
    />
  );
}

export function ListPreviewRow({ list }: { list: ListPreviewData }) {
  const locale = useLocale();
  const tn = useTranslations("notifications");
  const changes = useUnreadItemCount(list.projectId, list.id, true);
  const taskUpdates = useNotificationDetails(list.projectId, "lists").filter(
    (entry) => entry.parentId === list.id,
  ).length;
  const { total, done } = list;
  const pending = total - done;
  const completed = total > 0 && pending === 0;

  return (
    <Link
      href={{
        pathname: "/groups/[projectId]/lists/[listId]",
        params: { projectId: list.projectId, listId: list.id },
      }}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent"
    >
      <div className="min-w-0 flex-1">
        {/* Done lists recede: muted name, faded ring. */}
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "truncate text-base",
              completed && "text-muted-foreground",
              changes > 0 && "font-semibold",
            )}
          >
            {list.name}
          </span>
          <UnreadDot
            projectId={list.projectId}
            itemId={list.id}
            count={changes}
          />
        </div>

        {taskUpdates > 0 && (
          <span className="text-xs font-semibold text-primary">
            {tn("taskUpdates", { count: taskUpdates })}
          </span>
        )}
        {list.description && (
          <div className="mt-0.5 truncate text-[13px] text-muted-foreground">
            {list.description}
          </div>
        )}

        {list.event && (
          <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <CalendarFold size={11} />
            {eventLocalStart(eventTimes(list.event)).toLocaleString(locale, {
              dateStyle: "medium",
            })}
          </div>
        )}
      </div>

      <ProgressRing done={done} pending={pending} total={total} />
    </Link>
  );
}

export function ListPreviewSkeleton() {
  return <Skeleton className="h-[54px] w-full rounded-none" />;
}
