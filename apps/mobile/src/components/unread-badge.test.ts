// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { UnreadDot } from "./unread-badge";

const mark = vi.fn();
let focused = true;
let uncovered = true;
let active = true;
vi.mock("expo-router", () => ({ useIsFocused: () => focused }));
vi.mock("react-native", () => ({
  AppState: { currentState: "active" },
  Dimensions: { get: () => ({ width: 320, height: 640 }) },
}));
vi.mock("react-native-reanimated", () => ({
  default: {
    View: ({ ref }: { ref: React.Ref<HTMLDivElement> }) =>
      createElement("div", { ref }),
  },
  FadeOut: { duration: () => null },
}));
vi.mock("@/ui", () => ({ useUncoveredBySheet: () => uncovered }));
vi.mock("@/theme", () => ({ useTheme: () => ({ primary: "blue" }) }));
vi.mock("@/i18n", () => ({ useTranslations: () => () => "Unread" }));
vi.mock("@/lib/notifications", () => ({
  useAppActive: () => active,
  useMarkNotificationsSeen: () => mark,
  useUnreadNotifications: () => [
    {
      projectId: "g",
      targets: [{ id: "event", ids: ["receipt"], gone: false }],
    },
  ],
}));

it("waits for the row to be in the scroll viewport on an active, uncovered screen", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = async () =>
    act(async () =>
      root.render(
        createElement(UnreadDot, { count: 1, itemId: "event", projectId: "g" }),
      ),
    );
  try {
    await render();
    let top = 300;
    container.getBoundingClientRect = () => new DOMRect(0, 0, 320, 250);
    const dot = container.firstElementChild;
    if (!dot) throw Error("missing dot");
    dot.getBoundingClientRect = () => new DOMRect(20, top, 8, 8);
    vi.advanceTimersByTime(1800);
    top = 50;
    vi.advanceTimersByTime(750);
    uncovered = false;
    await render();
    vi.advanceTimersByTime(1800);
    uncovered = true;
    focused = false;
    await render();
    vi.advanceTimersByTime(1800);
    focused = true;
    active = false;
    await render();
    vi.advanceTimersByTime(1800);
    active = true;
    await render();
    vi.advanceTimersByTime(950);
    expect(mark).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(mark).toHaveBeenCalledExactlyOnceWith(["receipt"]);
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
