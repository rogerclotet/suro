import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { getTimeString } from "../../get-time-string";

const slots = Array.from(
  { length: 96 },
  (_, i) =>
    `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`,
);

// Let numeric keyboards enter 930 or 0930 as well as 9:30 or 09:30.
const timePattern = "([01]?[0-9]|2[0-3]):?([0-5][0-9])";
const validTime = new RegExp(`^${timePattern}$`);

export function EventTimeField({
  label,
  pickerLabel,
  date,
  onChange,
}: {
  label: string;
  pickerLabel: string;
  date: Date;
  onChange: (hour: number, minute: number) => void;
}) {
  const t = useTranslations("calendar");
  const id = useId();
  const value = getTimeString(date);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const choices = slots.includes(value) ? slots : [...slots, value].sort();
  function commit(next: string) {
    const match = validTime.exec(next);
    if (!match) {
      setInvalid(true);
      return;
    }
    setDraft(null);
    setInvalid(false);
    if (next !== value) onChange(Number(match[1]), Number(match[2]));
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          required
          inputMode="numeric"
          pattern={timePattern}
          maxLength={5}
          className="h-11 pr-11 font-medium tabular-nums md:text-base"
          value={draft ?? value}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          onBlur={(e) => commit(e.target.value)}
          onInvalid={() => setInvalid(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
        <Select value={invalid ? "" : value} onValueChange={commit}>
          <SelectTrigger
            aria-label={pickerLabel}
            className="absolute inset-y-0 right-0 size-11 justify-center border-none bg-transparent p-0 text-primary"
          />
          <SelectContent align="end" className="max-h-60">
            {choices.map((slot) => (
              <SelectItem key={slot} value={slot} className="h-10 tabular-nums">
                {slot}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {invalid && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {t("invalidTime")}
        </p>
      )}
    </div>
  );
}
