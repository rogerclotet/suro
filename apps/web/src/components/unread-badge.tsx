"use client";
import { SEEN_DELAY_MS, visibleReceiptIds } from "domain/notifications";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  useMarkNotificationsSeen,
  useUnreadNotifications,
} from "@/lib/queries/use-notifications";
import { cn } from "@/lib/utils";

type BadgeProps = { count: number; className?: string };
type Row = { projectId: string; itemId: string; snapshot?: readonly string[] };

export function UnreadBadge({
  count,
  className,
  ref,
}: BadgeProps & { ref?: React.Ref<HTMLSpanElement> }) {
  const t = useTranslations("notifications");
  const [mounted, setMounted] = useState(count > 0);
  useEffect(() => {
    if (count) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), 200);
    return () => clearTimeout(timer);
  }, [count, mounted]);
  if (!count && !mounted) return null;
  return (
    <span
      ref={ref}
      role="status"
      aria-hidden={!count}
      aria-label={t("unreadCount", { count })}
      className={cn(
        "inline-block size-2 shrink-0 rounded-full bg-primary transition-opacity duration-200 motion-reduce:transition-none",
        !count && "opacity-0",
        className,
      )}
    />
  );
}

export function UnreadDot({ count, ...row }: BadgeProps & Row) {
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <>
      <UnreadBadge ref={ref} count={count} />
      {count > 0 && <ObserveRow {...row} marker={ref} />}
    </>
  );
}

function ObserveRow({
  projectId,
  itemId,
  snapshot,
  marker,
}: Row & { marker: React.RefObject<HTMLSpanElement | null> }) {
  const ids = visibleReceiptIds(
    useUnreadNotifications(),
    projectId,
    itemId,
    snapshot,
  );
  const mark = useMarkNotificationsSeen(projectId, true);
  const seen = useEffectEvent(() => void mark(ids));
  const key = ids.join(",");
  useEffect(() => {
    const node = marker.current;
    if (!node || !key || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = false;
    const update = () => {
      clearTimeout(timer);
      if (
        !visible ||
        document.visibilityState !== "visible" ||
        node.closest('[aria-hidden="true"],[inert]')
      )
        return;
      timer = setTimeout(() => {
        if (
          document.visibilityState === "visible" &&
          !node.closest('[aria-hidden="true"],[inert]')
        )
          seen();
      }, SEEN_DELAY_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visible = entry.intersectionRatio >= 0.9;
          update();
        }
      },
      { threshold: 0.9 },
    );
    observer.observe(node);
    const overlays = new MutationObserver(update);
    for (let parent = node.parentElement; parent; parent = parent.parentElement)
      overlays.observe(parent, {
        attributes: true,
        attributeFilter: ["aria-hidden", "inert"],
      });
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      overlays.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [marker, key]);
  return null;
}
