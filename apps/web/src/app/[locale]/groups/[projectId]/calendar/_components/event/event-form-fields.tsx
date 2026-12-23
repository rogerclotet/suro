"use client";

import { EVENT_DURATIONS, eventDurationMinutes } from "domain/events";
import { Clock, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { type UseFormReturn, useWatch } from "react-hook-form";
import type * as v from "valibot";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { eventSchema } from "./data";
import { EventTimeField } from "./event-time-field";
import { useEventDates } from "./use-event-dates";

export default function EventFormFields({
  form,
}: {
  form: UseFormReturn<v.InferInput<typeof eventSchema>>;
}) {
  const t = useTranslations("calendar");
  const tCommon = useTranslations("common");
  const {
    handleDatesChange,
    handleTimeChange,
    handleAllDayChange,
    handleDurationChange,
  } = useEventDates({ form });
  const [allDay, dates] = useWatch({
    control: form.control,
    name: ["allDay", "dates"],
  });
  const { from, to } = dates;
  const duration = from && to ? eventDurationMinutes({ from, to }) : undefined;

  return (
    <>
      <FormField
        control={form.control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{tCommon("name")}</FormLabel>
            <FormControl>
              <Input autoFocus {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="space-y-3">
        <DatePicker dates={{ from, to }} onDatesChange={handleDatesChange} />
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
          <Button
            type="button"
            aria-pressed={allDay}
            variant={allDay ? "default" : "ghost"}
            onClick={() => handleAllDayChange(true)}
          >
            <Sun />
            {t("allDay")}
          </Button>
          <Button
            type="button"
            aria-pressed={!allDay}
            variant={allDay ? "ghost" : "default"}
            onClick={() => handleAllDayChange(false)}
          >
            <Clock />
            {t("setTime")}
          </Button>
        </div>
        {!allDay && from && to && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <EventTimeField
                label={t("startTime")}
                pickerLabel={t("chooseStartTime")}
                date={from}
                onChange={(hour, minute) =>
                  handleTimeChange("from", hour, minute)
                }
              />
              <EventTimeField
                label={t("endTime")}
                pickerLabel={t("chooseEndTime")}
                date={to}
                onChange={(hour, minute) =>
                  handleTimeChange("to", hour, minute)
                }
              />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">
                {t("duration")}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {EVENT_DURATIONS.map((minutes) => (
                  <Button
                    type="button"
                    key={minutes}
                    aria-pressed={duration === minutes}
                    variant="outline"
                    className="rounded-full aria-pressed:border-primary aria-pressed:bg-muted aria-pressed:text-primary"
                    onClick={() => handleDurationChange(minutes)}
                  >
                    {t(`duration${minutes}`)}
                  </Button>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </div>
      <FormField
        control={form.control}
        name="description"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{tCommon("description")}</FormLabel>
            <FormControl>
              <Input {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
