import { describe, expect, it } from "vitest";
import {
  navigationUnreadCount,
  notificationDetails,
  type UnreadReceipts,
  unreadItemCount,
  visitedReceiptIds,
} from "./notifications";

const receipts: UnreadReceipts[] = [
  {
    projectId: "group",
    section: "lists",
    ids: ["groceries-2", "chores", "groceries-1", "deleted"],
    targets: [
      { id: "groceries", ids: ["groceries-2", "groceries-1"], gone: false },
      { id: "chores", ids: ["chores"], gone: false },
      { id: "deleted-list", ids: ["deleted"], gone: true },
    ],
  },
  {
    projectId: "group",
    section: "files",
    ids: ["file-1", "file-2"],
    targets: [],
  },
  {
    projectId: "other",
    section: "lists",
    ids: ["elsewhere"],
    targets: [{ id: "groceries", ids: ["elsewhere"], gone: true }],
  },
];

describe("notification visits", () => {
  it("reads only the opened item, never its neighbours or another group", () => {
    expect(
      visitedReceiptIds(receipts, {
        projectId: "group",
        scope: "item",
        id: "groceries",
      }),
    ).toEqual(["groceries-2", "groceries-1"]);
  });

  it("clears only vanished items from a section index", () => {
    expect(
      visitedReceiptIds(receipts, {
        projectId: "group",
        scope: "index",
        section: "lists",
      }),
    ).toEqual(["deleted"]);
  });

  it("reads a whole page-level section", () => {
    expect(
      visitedReceiptIds(receipts, {
        projectId: "group",
        scope: "page",
        section: "files",
      }),
    ).toEqual(["file-1", "file-2"]);
  });

  it("counts an item's receipts within its group", () => {
    expect(unreadItemCount(receipts, "group", "groceries")).toBe(2);
    expect(unreadItemCount(receipts, "group", "missing")).toBe(0);
    expect(unreadItemCount(receipts, "other", "groceries")).toBe(0);
  });
});

it("keeps exact task updates unread when opening their list, and templates out of its badge", () => {
  const section = {
    projectId: "group",
    section: "lists",
    count: 4,
    ids: ["new-list", "new-task", "old-task", "new-template"],
    targets: [
      {
        id: "list",
        kind: "lists",
        ids: ["new-list", "new-task", "old-task"],
        gone: false,
      },
      { id: "template", kind: "templates", ids: ["new-template"], gone: false },
    ],
    details: [
      {
        id: "new-task",
        itemId: "task",
        parentId: "list",
        reason: "assigned",
        gone: false,
      },
      {
        id: "old-task",
        itemId: "deleted-task",
        parentId: "list",
        reason: "due",
        gone: true,
      },
    ],
  } satisfies UnreadReceipts & { count: number };
  expect(
    visitedReceiptIds([section], {
      projectId: "group",
      scope: "item",
      id: "list",
    }),
  ).toEqual(["new-list", "old-task"]);
  expect(navigationUnreadCount(section)).toBe(2);
  expect(unreadItemCount([section], "group", "list", true)).toBe(1);
  expect(unreadItemCount([section], "group", "template")).toBe(1);
  expect(
    notificationDetails([section], "group", "lists").map((entry) => entry.id),
  ).toEqual(["new-task"]);
});
