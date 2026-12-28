import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { UnreadDot } from "./unread-badge";

const mark = vi.fn();
let ids = ["first"];
vi.mock("next-intl", () => ({ useTranslations: () => () => "Unread" }));
vi.mock("@/lib/queries/use-notifications", () => ({
  useMarkNotificationsSeen: () => mark,
  useUnreadNotifications: () => [
    { projectId: "g", targets: [{ id: "event", ids, gone: false }] },
  ],
}));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("requires a continuous second in view, restarting after scrolling, hiding or a live update", () => {
  vi.useFakeTimers();
  let report: (ratio: number) => void = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        callback: (entries: { intersectionRatio: number }[]) => void,
      ) {
        report = (ratio) => callback([{ intersectionRatio: ratio }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  const visibility = vi
    .spyOn(document, "visibilityState", "get")
    .mockReturnValue("visible");
  const dot = () => (
    <UnreadDot projectId="g" itemId="event" count={ids.length} />
  );
  const view = render(dot());
  const tick = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  report(1);
  tick(950);
  report(0);
  tick(1500);
  report(1);
  tick(750);
  visibility.mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  tick(2000);
  visibility.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  tick(900);
  ids = ["second", "first"];
  view.rerender(dot());
  report(1);
  tick(999);
  expect(mark).not.toHaveBeenCalled();
  tick(1);
  expect(mark).toHaveBeenCalledExactlyOnceWith(["second", "first"]);
  view.unmount();
});
