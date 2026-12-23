import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useForm } from "react-hook-form";
import type * as v from "valibot";
import { afterEach, expect, it, vi } from "vitest";
import { Form } from "@/components/ui/form";
import messages from "@/i18n/messages/en.json";
import type { eventSchema } from "./data";
import EventFormFields from "./event-form-fields";

function Example() {
  const day = new Date(2030, 0, 16);
  const form = useForm<v.InferInput<typeof eventSchema>>({
    defaultValues: {
      name: "Dinner",
      description: "",
      allDay: true,
      dates: { from: day, to: day },
    },
  });
  return (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <Form {...form}>
        <form>
          <EventFormFields form={form} />
        </form>
      </Form>
    </NextIntlClientProvider>
  );
}
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

function choose(label: string) {
  fireEvent.click(screen.getByRole("button", { name: label }));
}
function typeTime(label: string, value: string) {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}
it("keeps clocks hidden until Set time, accepts numeric keyboard input and restores custom times", () => {
  render(<Example />);
  expect(screen.queryByLabelText("Start time")).toBeNull();
  choose("Set time");
  expect(screen.getByLabelText("Start time")).toHaveProperty("value", "09:00");
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "10:00");
  choose("2 hr");
  typeTime("Start time", "2117");
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "23:17");
  typeTime("End time", "22:45");
  choose("All day");
  expect(screen.queryByLabelText("End time")).toBeNull();
  choose("Set time");
  expect(screen.getByLabelText("Start time")).toHaveProperty("value", "21:17");
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "22:45");
  choose("30 min");
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "21:47");
});
it("flags invalid clock values and accepts corrections", () => {
  render(<Example />);
  choose("Set time");
  typeTime("Start time", "25:30");
  expect(screen.getByText(messages.calendar.invalidTime)).toBeTruthy();
  typeTime("Start time", "935");
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "10:35");
  expect(screen.queryByText(messages.calendar.invalidTime)).toBeNull();
});
it("offers quarter-hour choices alongside exact keyboard entry", async () => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
  render(<Example />);
  choose("Set time");
  fireEvent.keyDown(
    screen.getByRole("combobox", { name: "Choose a start time" }),
    { key: "ArrowDown" },
  );
  const list = within(await screen.findByRole("listbox"));
  expect(list.getAllByRole("option")).toHaveLength(96);
  fireEvent.keyDown(list.getByRole("option", { name: "13:45" }), {
    key: "Enter",
  });
  expect(screen.getByLabelText("End time")).toHaveProperty("value", "14:45");
});
