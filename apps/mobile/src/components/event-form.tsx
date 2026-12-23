import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import {
  changeEventDays,
  changeEventTime,
  createEventDateDraft,
  EVENT_DURATIONS,
  type EventDateDraft,
  type EventDates,
  editEventDateDraft,
  eventDatesForMutation,
  eventDurationMinutes,
  setEventDuration,
  toggleEventAllDay,
} from "domain/events";
import { Clock, Sun } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { MonthGrid } from "@/components/month-grid";
import { TimeStepper, timeOf } from "@/components/time-stepper";
import { useLocale, useTranslations } from "@/i18n";
import { useMediumDate } from "@/lib/datetime";
import { inclusiveDayCount, sameDay, startOfDay } from "@/lib/event-dates";
import { useTheme, useThemePreference } from "@/theme";
import { Button, Field, Segmented, Sheet, Text } from "@/ui";

const SCREEN_HEIGHT = Dimensions.get("window").height;

export type EventFormValues = {
  name: string;
  description: string;
  startAt: number;
  endAt: number;
  allDay: boolean;
};

export function EventForm({
  visible,
  initial,
  defaultDate,
  title,
  busy,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  /** Present → edit mode; absent → create mode. */
  initial?: EventFormValues | null;
  defaultDate?: Date;
  title: string;
  busy?: boolean;
  onSubmit: (values: EventFormValues) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const { preference } = useThemePreference();
  const tCalendar = useTranslations("calendar");
  const tCommon = useTranslations("common");
  const tForm = useTranslations("mobile.eventForm");
  const mediumDate = useMediumDate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<EventDateDraft>(() =>
    createEventDateDraft(new Date()),
  );
  const { allDay } = draft;
  const fromDay = startOfDay(draft.dates.from);
  const toDay = startOfDay(draft.dates.to);
  const [picker, setPicker] = useState<{
    endpoint: keyof EventDates;
    value: Date;
  } | null>(null);
  const duration = eventDurationMinutes(draft.dates);
  const [pickerMonth, setPickerMonth] = useState(() => startOfDay(new Date()));
  // Which endpoint the next calendar tap sets. Surfaced in the UI (the active
  // row is highlighted) so the two-tap "pick start, pick end" flow is visible.
  const [target, setTarget] = useState<"start" | "end">("start");

  // Read latest props inside the open-transition effect without making them
  // reactive deps (which would reset the form on every parent re-render).
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const defaultDateRef = useRef(defaultDate);
  defaultDateRef.current = defaultDate;

  useEffect(() => {
    if (!visible) {
      return;
    }
    setTarget("start");
    setPicker(null);
    const init = initialRef.current;
    const next = init
      ? editEventDateDraft(init)
      : createEventDateDraft(defaultDateRef.current ?? new Date());
    setName(init?.name ?? "");
    setDescription(init?.description ?? "");
    setDraft(next);
    setPickerMonth(startOfDay(next.dates.from));
  }, [visible]);

  function handleSelectDay(day: Date) {
    const days =
      target === "start"
        ? {
            from: day,
            to: sameDay(fromDay, toDay) || day > toDay ? day : toDay,
          }
        : {
            from: day < fromDay ? day : fromDay,
            to: day < fromDay ? toDay : day,
          };
    setDraft(changeEventDays(draft, days));
    setTarget(target === "start" ? "end" : "start");
  }

  function changeTime(endpoint: keyof EventDates, value: Date) {
    setDraft({
      allDay: false,
      dates: changeEventTime(
        draft.dates,
        endpoint,
        value.getHours(),
        value.getMinutes(),
      ),
    });
    setPicker(null);
  }

  function pickTime(endpoint: keyof EventDates) {
    Keyboard.dismiss();
    const value = draft.dates[endpoint];
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        mode: "time",
        value,
        onValueChange: (_, next) => changeTime(endpoint, next),
      });
    } else {
      setPicker({ endpoint, value });
    }
  }

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, description, ...eventDatesForMutation(draft) });
  }

  const dayCount = inclusiveDayCount(fromDay, toDay);

  return (
    <Sheet visible={visible} onClose={onClose}>
      {picker ? (
        <View style={{ gap: 12 }}>
          <Text size={18} weight="700">
            {tCalendar(picker.endpoint === "from" ? "startTime" : "endTime")} ·{" "}
            {mediumDate(draft.dates[picker.endpoint])}
          </Text>
          <DateTimePicker
            display="spinner"
            mode="time"
            style={{ alignSelf: "center" }}
            value={picker.value}
            themeVariant={preference === "system" ? undefined : preference}
            textColor={t.text}
            onValueChange={(_, value) => setPicker({ ...picker, value })}
          />
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <Button
              title={tCommon("cancel")}
              variant="ghost"
              onPress={() => setPicker(null)}
            />
            <Button
              title={tCommon("confirm")}
              onPress={() => changeTime(picker.endpoint, picker.value)}
            />
          </View>
        </View>
      ) : (
        <ScrollView
          // Fill the sheet when it has an explicit height (keyboard open) so the
          // month grid and save button stay reachable by scrolling.
          style={{ flex: 1, maxHeight: SCREEN_HEIGHT * 0.85 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
          showsVerticalScrollIndicator={false}
        >
          <Text size={18} weight="700">
            {title}
          </Text>
          <Field
            placeholder={tForm("namePlaceholder")}
            value={name}
            onChangeText={setName}
            autoFocus={!initial && !name}
          />
          <Segmented
            options={[
              {
                key: "allDay",
                icon: Sun,
                label: tForm("allDay"),
                active: allDay,
                onPress: () => setDraft(toggleEventAllDay(draft, true)),
              },
              {
                key: "timed",
                icon: Clock,
                label: tCalendar("setTime"),
                active: !allDay,
                onPress: () => {
                  Keyboard.dismiss();
                  setDraft(toggleEventAllDay(draft, false));
                },
              },
            ]}
          />

          {/* Date + time and the picker live in one card so the highlighted row
            and the matching calendar range read as a single connected control. */}
          <View
            style={{
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            <EndpointRow
              label={tForm("starts")}
              dateText={mediumDate(fromDay)}
              active={target === "start"}
              onPress={() => setTarget("start")}
              time={allDay ? undefined : draft.dates.from}
              onPick={() => pickTime("from")}
              onChange={(value) => changeTime("from", value)}
            />
            <View style={{ height: 1, backgroundColor: t.border }} />
            <EndpointRow
              label={tForm("ends")}
              dateText={mediumDate(toDay)}
              active={target === "end"}
              onPress={() => setTarget("end")}
              time={allDay ? undefined : draft.dates.to}
              onPick={() => pickTime("to")}
              onChange={(value) => changeTime("to", value)}
              span={
                allDay && dayCount > 1
                  ? tForm("daysCount", { days: dayCount })
                  : undefined
              }
            />
            <View style={{ height: 1, backgroundColor: t.border }} />
            {!allDay && (
              <View
                style={{
                  padding: 12,
                  gap: 6,
                  borderBottomWidth: 1,
                  borderColor: t.border,
                }}
              >
                <Text size={13} weight="700" muted>
                  {tCalendar("duration")}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {EVENT_DURATIONS.map((minutes) => {
                    const selected = duration === minutes;
                    return (
                      <Pressable
                        key={minutes}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() =>
                          setDraft({
                            allDay: false,
                            dates: setEventDuration(draft.dates, minutes),
                          })
                        }
                        style={{
                          flex: 1,
                          minHeight: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 24,
                          borderWidth: 1,
                          borderColor: selected ? t.primary : t.border,
                          backgroundColor: selected
                            ? t.primaryLight
                            : "transparent",
                        }}
                      >
                        <Text
                          weight="700"
                          size={14}
                          style={{ color: selected ? t.primary : t.text }}
                        >
                          {tCalendar(`duration${minutes}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            <View style={{ padding: 8 }}>
              <Text
                muted
                size={12}
                style={{ paddingHorizontal: 4, paddingBottom: 6 }}
              >
                {tForm("pickHint")}
              </Text>
              <MonthGrid
                month={pickerMonth}
                onChangeMonth={setPickerMonth}
                onSelectDay={handleSelectDay}
                selectedStart={fromDay}
                selectedEnd={toDay}
              />
            </View>
          </View>

          <Field
            placeholder={tForm("descriptionPlaceholder")}
            value={description}
            onChangeText={setDescription}
          />

          <Button
            title={busy ? tForm("saving") : tForm("save")}
            disabled={busy || name.trim().length === 0}
            onPress={submit}
          />
        </ScrollView>
      )}
    </Sheet>
  );
}

// Keep date and time as sibling controls so tapping a clock never retargets the calendar.
function EndpointRow({
  label,
  dateText,
  active,
  time,
  span,
  onPick,
  onChange,
  onPress,
}: {
  label: string;
  dateText: string;
  active: boolean;
  time?: Date;
  span?: string;
  onPick: () => void;
  onChange: (value: Date) => void;
  onPress: () => void;
}) {
  const t = useTheme();
  const locale = useLocale();
  const clock = time?.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingRight: 12,
        gap: 8,
        backgroundColor: active ? `${t.primary}14` : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={{
          flex: 1,
          paddingVertical: 10,
          paddingLeft: 12,
          borderLeftWidth: 3,
          borderLeftColor: active ? t.primary : "transparent",
        }}
      >
        <Text
          size={12}
          weight="700"
          style={{ color: active ? t.primary : t.muted, letterSpacing: 0.4 }}
        >
          {label.toUpperCase()}
        </Text>
        <Text size={16} weight="700">
          {dateText}
        </Text>
      </Pressable>
      {span && (
        <Text size={13} weight="700" style={{ color: t.primary }}>
          {span}
        </Text>
      )}
      {time &&
        (Platform.OS === "web" ? (
          <TimeStepper
            value={timeOf(time.getTime())}
            onChange={({ hour, minute }) => {
              const next = new Date(time);
              next.setHours(hour, minute);
              onChange(next);
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} ${clock}`}
            onPress={onPick}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 10,
              minHeight: 44,
              paddingHorizontal: 12,
              borderWidth: 1,
              borderColor: t.border,
              backgroundColor: t.inputBg,
            }}
          >
            <Clock size={16} color={t.primary} />
            <Text
              size={17}
              weight="700"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {clock}
            </Text>
          </Pressable>
        ))}
    </View>
  );
}
