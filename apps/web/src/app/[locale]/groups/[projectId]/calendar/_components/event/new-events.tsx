"use client";

import { formatEventSchedule } from "domain/events";
import { useLocale, useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";
import EventDetail from "@/app/[locale]/groups/[projectId]/calendar/[eventId]/_components/event-detail";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UnreadDot } from "@/components/unread-badge";
import { unreadItems } from "@/lib/notifications";
import {
  useMarkNotificationsSeen,
  useUnreadNotifications,
} from "@/lib/queries/use-notifications";

export default function NewEvents({ projectId }: { projectId: string }) {
  const unread = useUnreadNotifications();
  const markSeen = useMarkNotificationsSeen(projectId);
  const t = useTranslations("calendar");
  const tn = useTranslations("notifications");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const events = unreadItems(unread, projectId, "calendar").flatMap(
    ({ id, ids, event, gone }) =>
      event && !gone ? [{ id, ids, ...event }] : [],
  );
  const [batch, setBatch] = useState<typeof events | null>(null);
  const [selected, setSelected] = useState<(typeof events)[number] | null>(
    null,
  );
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (selected) {
      backRef.current?.focus();
    } else {
      selectedRowRef.current?.focus({ preventScroll: true });
    }
  }, [selected]);

  const pending = new Set(events.flatMap((event) => event.ids));
  const batchIds = (batch ?? []).flatMap((event) =>
    event.ids.filter((id) => pending.has(id)),
  );

  if (!events.length && !batch) return null;

  return (
    <Dialog
      open={batch !== null}
      onOpenChange={(open) => {
        setBatch(open ? events : null);
        setSelected(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {t("newEvents")}
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-2xl"
      >
        <DialogTitle className="pr-8">{t("newEvents")}</DialogTitle>
        <div hidden={selected !== null} className="min-h-0 overflow-y-auto">
          <ul className="divide-y divide-border">
            {batch?.map((event) => {
              const isNew = event.ids.some((id) => pending.has(id));
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 px-1 py-3 text-left hover:bg-accent"
                    onClick={(eventClick) => {
                      selectedRowRef.current = eventClick.currentTarget;
                      setSelected(event);
                    }}
                  >
                    <UnreadDot
                      projectId={projectId}
                      itemId={event.id}
                      snapshot={event.ids}
                      count={isNew ? 1 : 0}
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      <span className="block font-semibold">{event.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {formatEventSchedule(event, locale, t("allDay"))}
                      </span>
                    </span>
                    {!isNew && (
                      <span className="text-xs text-muted-foreground">
                        {tn("reviewed")}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {selected ? (
          <div className="overflow-y-auto">
            <Button
              ref={backRef}
              variant="ghost"
              size="sm"
              onClick={() => setSelected(null)}
            >
              {nav("back")}
            </Button>
            <EventDetail
              projectId={projectId}
              eventId={selected.id}
              seenReceiptIds={selected.ids}
            />
          </div>
        ) : batchIds.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void markSeen(batchIds)}
          >
            {tn("markAllSeen")}
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
