"use client";

import { format } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { HTMLAttributes } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { routing } from "@/i18n/routing";
import { getDateFnsLocaleForUi } from "@/lib/date-locale";
import { cn } from "@/lib/utils";

type Props = HTMLAttributes<HTMLDivElement> & {
  dates: DateRange;
  onDatesChange: (dates: DateRange | undefined) => void;
};

export function DatePicker({ dates, onDatesChange, className }: Props) {
  const locale = getDateFnsLocaleForUi(
    useLocale() as (typeof routing.locales)[number],
  );
  const t = useTranslations("lists");
  function handleSelect(range: DateRange | undefined) {
    if (range?.from && !range.to) {
      // Single click: normalize to same-day range immediately
      onDatesChange({ from: range.from, to: range.from });
    } else {
      onDatesChange(range);
    }
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant={"outline"}
            className={cn(
              "font-normal text-ellipsis",
              !dates && "text-muted-foreground",
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {dates?.from ? (
              dates.to !== undefined && !isSameDay(dates.from, dates.to) ? (
                <>
                  {format(dates.from, "dd LLL", { locale })} -{" "}
                  {format(dates.to, "dd LLL", { locale })}
                </>
              ) : (
                format(dates.from, "dd LLL, y", { locale })
              )
            ) : (
              <span>{t("dueDatePlaceholder")}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            autoFocus
            mode="range"
            min={1}
            defaultMonth={dates?.from}
            selected={dates}
            onSelect={handleSelect}
            locale={locale}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function isSameDay(date1: Date, date2: Date) {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}
