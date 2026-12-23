import {
  changeEventDays,
  changeEventTime,
  type EventDateDraft,
  type EventDates,
  type EventDuration,
  setEventDuration,
  toggleEventAllDay,
} from "domain/events";
import { useRef } from "react";
import type { DateRange } from "react-day-picker";
import type { UseFormReturn } from "react-hook-form";
import type * as v from "valibot";
import type { eventSchema } from "./data";

type EventFormValues = v.InferInput<typeof eventSchema>;

export function useEventDates({
  form,
}: {
  form: UseFormReturn<EventFormValues>;
}) {
  const timedDates = useRef<EventDates | null>(null);
  function currentDraft(): EventDateDraft {
    const value = form.getValues();
    const from = value.dates?.from ?? new Date();
    const dates = { from, to: value.dates?.to ?? from };
    return value.allDay
      ? { allDay: true, dates, timedDates: timedDates.current }
      : { allDay: false, dates };
  }
  function apply(draft: EventDateDraft) {
    timedDates.current = draft.allDay ? draft.timedDates : draft.dates;
    form.setValue("allDay", draft.allDay, { shouldDirty: true });
    form.setValue("dates", draft.dates, { shouldDirty: true });
  }
  function handleDatesChange(dates: DateRange | undefined) {
    if (!dates?.from) return;
    apply(
      changeEventDays(currentDraft(), {
        from: dates.from,
        to: dates.to ?? dates.from,
      }),
    );
  }
  return {
    handleDatesChange,
    handleTimeChange: (
      endpoint: keyof EventDates,
      hour: number,
      minute: number,
    ) =>
      apply({
        allDay: false,
        dates: changeEventTime(currentDraft().dates, endpoint, hour, minute),
      }),
    handleDurationChange: (minutes: EventDuration) =>
      apply({
        allDay: false,
        dates: setEventDuration(currentDraft().dates, minutes),
      }),
    handleAllDayChange: (checked: boolean) =>
      apply(toggleEventAllDay(currentDraft(), checked)),
  };
}
