import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Id } from "backend/convex/_generated/dataModel";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";
import messages from "@/i18n/messages/en.json";
import type { UnreadSection } from "@/lib/notifications";
import NewEvents from "./new-events";

const { state, markSeen } = vi.hoisted(() => ({
  state: { sections: [] as UnreadSection[] },
  markSeen: vi.fn(),
}));

vi.mock("@/lib/queries/use-notifications", () => ({
  useMarkNotificationsSeen: () => markSeen,
  useUnreadNotifications: () => state.sections,
}));

vi.mock(
  "@/app/[locale]/groups/[projectId]/calendar/[eventId]/_components/event-detail",
  () => ({
    default: ({ eventId }: { eventId: string }) => <p>{eventId}</p>,
  }),
);

const projectId = "group" as Id<"projects">;
function event(id: string, name: string, startAt: number) {
  return {
    id: id as Id<"events">,
    kind: "calendar" as const,
    ids: [`receipt-${id}` as Id<"notifications">],
    gone: false,
    count: 1,
    event: { name, startAt, endAt: startAt + 86400000, allDay: true },
  };
}

function unread(...targets: ReturnType<typeof event>[]): UnreadSection[] {
  return [
    {
      projectId,
      section: "calendar",
      count: targets.length,
      ids: targets.flatMap((target) => target.ids),
      latestId: "latest" as Id<"notifications">,
      destination: { kind: "path", path: "/" },
      targets,
    },
  ];
}

it("keeps the session's full event batch and acknowledges only that batch", () => {
  const away = event("away", "Summer trip", Date.UTC(2027, 6, 9));
  const local = event("local", "Dinner", Date.UTC(2026, 11, 12));
  local.event = {
    name: "Dinner",
    startAt: new Date(2026, 11, 12, 19).getTime(),
    endAt: new Date(2026, 11, 12, 20, 30).getTime(),
    allDay: false,
  };
  const later = event(
    "later",
    "Event added during review",
    Date.UTC(2027, 2, 1),
  );
  state.sections = unread(away, local);

  const calendarReview = (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <NewEvents projectId={projectId} />
    </NextIntlClientProvider>
  );
  const view = render(calendarReview);
  fireEvent.click(screen.getByRole("button", { name: "New events (2)" }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText("Summer trip")).toBeTruthy();
  expect(within(dialog).getByText("Dinner")).toBeTruthy();
  expect(within(dialog).getByText(/All day/)).toBeTruthy();
  expect(within(dialog).getByText(/19:00 - 20:30/)).toBeTruthy();
  expect(markSeen).not.toHaveBeenCalled();

  fireEvent.click(within(dialog).getByRole("button", { name: /Summer trip/ }));
  expect(within(dialog).getByText("away")).toBeTruthy();
  state.sections = unread(later, local); // The opened event has been acknowledged.
  view.rerender(calendarReview);
  fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));

  expect(
    within(dialog).getByRole("button", { name: /Summer trip.*Seen/ }),
  ).toBeTruthy();
  expect(within(dialog).queryByText("Event added during review")).toBeNull();
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Mark all as seen" }),
  );
  expect(markSeen).toHaveBeenCalledExactlyOnceWith(local.ids);
});
