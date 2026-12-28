import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { calendarQueryBounds, formatEventSchedule } from "domain/events";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { CalendarSync } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import type { EventFormValues } from "@/components/event-form";
import { EventForm } from "@/components/event-form";
import { ExportCalendarSheet } from "@/components/export-calendar-sheet";
import { sectionHeaderBadges } from "@/components/header-badges";
import { MonthGrid, monthGridRange } from "@/components/month-grid";
import { UnreadDot } from "@/components/unread-badge";
import { useLocale, useTranslations } from "@/i18n";
import { useFormatEventTime, useLongDate } from "@/lib/datetime";
import { isEventOnDay, startOfDay } from "@/lib/event-dates";
import { unreadItems } from "@/lib/notification-routing";
import {
  useMarkNotificationsSeen,
  useUnreadItemCount,
  useUnreadNotifications,
} from "@/lib/notifications";
import { usePersistentQuery } from "@/lib/offline";
import { useProjectId } from "@/lib/project-id";
import { useTheme } from "@/theme";
import { Button, Fab, Loading, Screen, Sheet, Text, useFabScroll } from "@/ui";

type CalendarEvent = FunctionReturnType<typeof api.events.listByRange>[number];

export default function CalendarScreen() {
  const pid = useProjectId();
  const router = useRouter();
  const t = useTheme();
  const tCal = useTranslations("mobile.calendar");
  const longDate = useLongDate();

  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  // Home's "events today" opens today even when an earlier visit left the
  // calendar on another day. Each tap sends its own time, so a repeat tap
  // still moves the calendar.
  const { today } = useLocalSearchParams<{ today?: string }>();
  const [shownToday, setShownToday] = useState(today);
  if (today !== shownToday) {
    setShownToday(today);
    const day = new Date(Number(today));
    if (today && Number.isFinite(day.getTime())) {
      setMonth(new Date(day.getFullYear(), day.getMonth(), 1));
      setSelectedDay(startOfDay(day));
    }
  }
  const [creating, setCreating] = useState(false);
  const fab = useFabScroll();
  const [exporting, setExporting] = useState(false);

  // Query the whole visible 6-week grid, not just the calendar month, so events
  // on the leading/trailing days of the adjacent months (shown at the grid's
  // edges) still get their dots and appear when such a day is selected.
  const { from, to } = useMemo(() => {
    const { start, end } = monthGridRange(month);
    return calendarQueryBounds(start, end);
  }, [month]);

  const events = usePersistentQuery(api.events.listByRange, {
    projectId: pid,
    from,
    to,
  });
  const createEvent = useMutation(api.events.create);

  // Each event gets a stable Catppuccin accent (theme-aware: Latte on light,
  // Mocha on dark), reused for both its calendar dots and its list card.
  const colorById = useMemo(() => {
    const map = new Map<Id<"events">, { color: string; onPrimary: string }>();
    (events ?? []).forEach((event, index) => {
      const i = index % t.event.length;
      map.set(event._id, {
        color: t.event[i] as string,
        onPrimary: t.eventOnPrimary[i] as string,
      });
    });
    return map;
  }, [events, t.event, t.eventOnPrimary]);

  function dotsForDay(
    day: Date,
  ): { key: string; color: string; onPrimary: string }[] {
    if (!events) {
      return [];
    }
    return events
      .filter((event) => isEventOnDay(event, day))
      .slice(0, 3)
      .map((event) => {
        const accent = colorById.get(event._id);
        return {
          key: event._id,
          color: accent?.color ?? (t.event[0] as string),
          onPrimary: accent?.onPrimary ?? (t.eventOnPrimary[0] as string),
        };
      });
  }

  const selectedEvents = useMemo(
    () => (events ?? []).filter((event) => isEventOnDay(event, selectedDay)),
    [events, selectedDay],
  );

  async function handleCreate(values: EventFormValues) {
    setCreating(false);
    await createEvent({ projectId: pid, ...values });
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: tCal("title"),
          ...sectionHeaderBadges(
            "calendar",
            {
              onPress: () => setCreating(true),
              label: tCal("newEvent"),
            },
            [
              {
                icon: CalendarSync,
                onPress: () => setExporting(true),
                label: tCal("exportCalendar"),
              },
            ],
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={{
          // Slightly tighter horizontal padding so the month grid's day tiles
          // can grow — they fill their flex cells.
          paddingHorizontal: 10,
          paddingTop: 12,
          paddingBottom: 96,
        }}
        onScroll={fab.onScroll}
        scrollEventThrottle={16}
      >
        <MonthGrid
          month={month}
          onChangeMonth={setMonth}
          onSelectDay={setSelectedDay}
          selectedStart={selectedDay}
          dotsForDay={dotsForDay}
          swipeToChangeMonth
        />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 8,
            marginTop: 16,
            marginBottom: 8,
          }}
        >
          <Text size={17} weight="700" style={{ flexShrink: 1 }}>
            {longDate(selectedDay)}
          </Text>
          <NewEvents
            onOpen={(eventId) => router.push(`/${pid}/calendar/${eventId}`)}
          />
        </View>

        {events === undefined ? (
          <Loading />
        ) : selectedEvents.length === 0 ? (
          <Text muted style={{ fontStyle: "italic", paddingVertical: 8 }}>
            {tCal("noEventsForDay")}
          </Text>
        ) : (
          <View style={{ gap: 0 }}>
            {selectedEvents.map((event) => (
              <EventCard
                key={event._id}
                event={event}
                color={
                  colorById.get(event._id)?.color ?? (t.event[0] as string)
                }
                onPress={() => router.push(`/${pid}/calendar/${event._id}`)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <Fab
        onPress={() => setCreating(true)}
        label={tCal("newEvent")}
        extended={fab.extended}
      />
      <EventForm
        visible={creating}
        defaultDate={selectedDay}
        title={tCal("newEvent")}
        onSubmit={handleCreate}
        onClose={() => setCreating(false)}
      />
      <ExportCalendarSheet
        projectId={pid}
        visible={exporting}
        onClose={() => setExporting(false)}
      />
    </Screen>
  );
}

function NewEvents({ onOpen }: { onOpen: (eventId: string) => void }) {
  const pid = useProjectId();
  const t = useTheme();
  const locale = useLocale();
  const tn = useTranslations("notifications");
  const tCal = useTranslations("mobile.calendar");
  const unread = useUnreadNotifications();
  const markSeen = useMarkNotificationsSeen(pid);
  const events = unreadItems(unread, pid, "calendar").flatMap(
    ({ id, ids, event, gone }) =>
      event && !gone ? [{ id, ids, ...event }] : [],
  );
  const [batch, setBatch] = useState<typeof events | null>(null);
  const [visible, setVisible] = useState(false);
  const offset = useRef(0);
  const [restoreOffset, setRestoreOffset] = useState(0);
  const opening = useRef<string | null>(null);
  const returning = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (returning.current) {
        returning.current = false;
        setVisible(true);
      }
    }, []),
  );
  const pending = new Set(events.flatMap((event) => event.ids));
  const batchIds = (batch ?? []).flatMap((event) =>
    event.ids.filter((id) => pending.has(id)),
  );

  return (
    <>
      {events.length > 0 && (
        <Pressable
          accessibilityRole="button"
          style={{ paddingVertical: 8 }}
          onPress={() => {
            setRestoreOffset(0);
            setBatch(events);
            setVisible(true);
          }}
        >
          <Text weight="700" style={{ color: t.primary }}>
            {tCal("newEvents")}
          </Text>
        </Pressable>
      )}
      <Sheet
        visible={visible}
        onClose={() => {
          setVisible(false);
          setBatch(null);
          opening.current = null;
        }}
        onClosed={() => {
          if (!opening.current) return;
          const eventId = opening.current;
          opening.current = null;
          returning.current = true;
          onOpen(eventId);
        }}
      >
        <Text size={18} weight="700">
          {tCal("newEvents")}
        </Text>
        <ScrollView
          style={{ flexShrink: 1, maxHeight: 420 }}
          contentOffset={{ x: 0, y: restoreOffset }}
          scrollEventThrottle={16}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
          }}
        >
          {batch?.map((event) => {
            const isNew = event.ids.some((id) => pending.has(id));
            return (
              <Pressable
                key={event.id}
                onPress={() => {
                  opening.current = event.id;
                  setRestoreOffset(offset.current);
                  setVisible(false);
                }}
                accessibilityRole="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: t.border,
                }}
              >
                <UnreadDot
                  projectId={pid}
                  itemId={event.id}
                  snapshot={event.ids}
                  count={isNew ? 1 : 0}
                />
                <View style={{ flex: 1 }}>
                  <Text weight="700">{event.name}</Text>
                  <Text muted size={13}>
                    {formatEventSchedule(event, locale, tCal("allDay"))}
                  </Text>
                </View>
                {!isNew && (
                  <Text muted size={12}>
                    {tn("reviewed")}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
        {batchIds.length > 0 && (
          <Button
            title={tn("markAllSeen")}
            onPress={() => void markSeen(batchIds)}
          />
        )}
      </Sheet>
    </>
  );
}

function EventCard({
  event,
  color,
  onPress,
}: {
  event: CalendarEvent;
  color: string;
  onPress: () => void;
}) {
  const t = useTheme();
  const formatTime = useFormatEventTime();
  const changes = useUnreadItemCount(event.projectId, event._id);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "stretch",
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 2,
        borderBottomWidth: 1,
        borderBottomColor: t.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 4,
          borderRadius: 2,
          backgroundColor: color,
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            size={16}
            weight="700"
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {event.name}
          </Text>
          <UnreadDot
            projectId={event.projectId}
            itemId={event._id}
            count={changes}
          />
        </View>
        <Text muted size={13}>
          {formatTime(event)}
        </Text>
        {event.description ? (
          <Text muted size={14} style={{ marginTop: 2 }} numberOfLines={2}>
            {event.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
