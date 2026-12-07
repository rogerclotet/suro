import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, expect, it, vi } from "vitest";
import messages from "@/i18n/messages/en.json";
import SoloExpensesView from "./solo-expenses-view";

const { captureException, ensureSoloPot, useSoloExpenses, useConvexAuth } =
  vi.hoisted(() => ({
    captureException: vi.fn(),
    ensureSoloPot: vi.fn(),
    useSoloExpenses: vi.fn(),
    useConvexAuth: vi.fn(),
  }));

vi.mock("convex/react", () => ({
  useConvexAuth,
  useMutation: () => ensureSoloPot,
}));
vi.mock("@/lib/error-reporting", () => ({ captureException }));
vi.mock("@/lib/queries/use-expenses", () => ({ useSoloExpenses }));
vi.mock("./solo-month-chart", () => ({ default: () => null }));
vi.mock("./create-solo-spending-button/create-solo-spending-button", () => ({
  default: () => <button type="button">Add expense</button>,
}));

function view() {
  return (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <SoloExpensesView projectId="personal" />
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  useConvexAuth.mockReturnValue({ isAuthenticated: true });
  ensureSoloPot.mockResolvedValue("solo-pot");
});

it("only sets up a missing pot once Convex confirms authentication", () => {
  useConvexAuth.mockReturnValue({ isAuthenticated: false });
  useSoloExpenses.mockReturnValue({
    potId: null,
    memberId: "user",
    spendings: [],
  });
  const { rerender } = render(view());
  expect(ensureSoloPot).not.toHaveBeenCalled();

  useConvexAuth.mockReturnValue({ isAuthenticated: true });
  useSoloExpenses.mockReturnValue(undefined);
  rerender(view());
  expect(ensureSoloPot).not.toHaveBeenCalled();

  useSoloExpenses.mockReturnValue({
    potId: "solo-pot",
    memberId: "user",
    spendings: [],
  });
  rerender(view());
  expect(ensureSoloPot).not.toHaveBeenCalled();

  useSoloExpenses.mockReturnValue({
    potId: null,
    memberId: "user",
    spendings: [],
  });
  rerender(view());
  expect(ensureSoloPot).toHaveBeenCalledExactlyOnceWith({
    projectId: "personal",
  });
});

it("shows a retry after setup fails and allows adding once the pot is available", async () => {
  useSoloExpenses.mockReturnValue({
    potId: null,
    memberId: "user",
    spendings: [],
  });
  const error = new Error("Setup failed");
  ensureSoloPot.mockRejectedValueOnce(error);
  const { rerender } = render(view());

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(captureException).toHaveBeenCalledExactlyOnceWith(error, {
    action: "ensure_solo_pot",
  });
  await waitFor(() => expect(ensureSoloPot).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

  useSoloExpenses.mockReturnValue({
    potId: "solo-pot",
    memberId: "user",
    spendings: [],
  });
  rerender(view());
  expect(screen.getByRole("button", { name: "Add expense" })).toBeTruthy();
});
