import { SEEN_DELAY_MS, visibleReceiptIds } from "domain/notifications";
import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent, useRef } from "react";
import { AppState, Dimensions, type View } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { useTranslations } from "@/i18n";
import {
  useAppActive,
  useMarkNotificationsSeen,
  useUnreadNotifications,
} from "@/lib/notifications";
import { useTheme } from "@/theme";
import { useUncoveredBySheet } from "@/ui";

export function UnreadBadge({
  count,
  ref,
}: {
  count: number;
  ref?: React.Ref<React.ComponentRef<typeof View>>;
}) {
  const t = useTheme();
  const tr = useTranslations("mobile.groups");
  return count ? (
    <Animated.View
      ref={ref}
      collapsable={false}
      exiting={FadeOut.duration(200)}
      accessible
      accessibilityLabel={tr("unreadCount", { count })}
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: t.primary,
        flexShrink: 0,
      }}
    />
  ) : null;
}

type Row = { projectId: string; itemId: string; snapshot?: readonly string[] };
export function UnreadDot({ count, ...row }: Row & { count: number }) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  return (
    <>
      <UnreadBadge ref={ref} count={count} />
      {count > 0 && <ObserveRow {...row} marker={ref} />}
    </>
  );
}

// A sheet or nested scroll view can clip a row inside the device window.
function visible(node: React.ComponentRef<typeof View>) {
  const rect = node.getBoundingClientRect();
  const { height, width } = Dimensions.get("window");
  if (
    !rect.width ||
    !rect.height ||
    rect.top < 0 ||
    rect.left < 0 ||
    rect.right > width ||
    rect.bottom > height
  )
    return false;
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const box = parent.getBoundingClientRect();
    if (box.height && (rect.top < box.top - 1 || rect.bottom > box.bottom + 1))
      return false;
  }
  return true;
}

function ObserveRow({
  projectId,
  itemId,
  snapshot,
  marker,
}: Row & { marker: React.RefObject<React.ComponentRef<typeof View> | null> }) {
  const focused = useIsFocused();
  const uncovered = useUncoveredBySheet();
  const active = useAppActive() && uncovered;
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
    if (!active || !focused || !key) return;
    let since: number | undefined;
    const timer = setInterval(() => {
      if (
        !marker.current ||
        AppState.currentState !== "active" ||
        !visible(marker.current)
      ) {
        since = undefined;
        return;
      }
      const now = performance.now();
      since ??= now;
      if (now - since >= SEEN_DELAY_MS) {
        clearInterval(timer);
        seen();
      }
    }, 150);
    return () => clearInterval(timer);
  }, [active, focused, key, marker]);
  return null;
}
