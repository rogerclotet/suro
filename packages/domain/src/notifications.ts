/**
 * Which unread receipts a screen reads. Both clients map their routes to a
 * `NotificationVisit` and share these rules, so a list read on the phone and
 * on the web clears the same receipts.
 *
 * The shapes mirror `notifications.unread` structurally, keeping this module
 * free of Convex types. `Id` stays generic so callers keep their branded ids.
 */

export type UnreadItem<Id extends string = string> = {
  /** The document the receipts are about: a list, template, event, pot or note. */
  id: string;
  ids: readonly Id[];
  kind?: string;
  /** The item was deleted or moved, so no screen is left to read it on. */
  gone: boolean;
};

type NotificationDetail<Id extends string> = {
  id: Id;
  itemId: string;
  parentId?: string;
  reason: "file" | "spending" | "assigned" | "due" | "invited" | "drawn";
  gone: boolean;
};

export type UnreadReceipts<Id extends string = string> = {
  projectId: string;
  section: string;
  ids: readonly Id[];
  targets: readonly UnreadItem<Id>[];
  details?: readonly NotificationDetail<Id>[];
};

export type NotificationVisit =
  /** A whole-section visit for legacy membership badges. */
  | { projectId: string; scope: "page"; section: string }
  /** A section index. It only clears items that no longer exist. */
  | { projectId: string; scope: "index"; section: string }
  /** One item's own screen. */
  | { projectId: string; scope: "item"; id: string };

function readIds<Id extends string>(
  receipt: UnreadReceipts<Id>,
  visit: NotificationVisit,
): readonly Id[] {
  if (receipt.projectId !== visit.projectId) return [];
  switch (visit.scope) {
    case "page":
      return receipt.section === visit.section ? receipt.ids : [];
    case "index":
      return receipt.section === visit.section
        ? [
            ...new Set([
              ...receipt.targets
                .filter((target) => target.gone)
                .flatMap((target) => target.ids),
              ...(receipt.details ?? [])
                .filter((entry) => entry.gone)
                .map((entry) => entry.id),
            ]),
          ]
        : [];
    case "item":
      return receipt.targets
        .filter((target) => target.id === visit.id)
        .flatMap((target) => target.ids)
        .filter(
          (id) =>
            !receipt.details?.some((entry) => entry.id === id && !entry.gone),
        );
  }
}

export function visitedReceiptIds<Id extends string>(
  receipts: readonly UnreadReceipts<Id>[],
  visit: NotificationVisit,
): Id[] {
  return receipts.flatMap((receipt) => readIds(receipt, visit));
}

export function unreadItemCount(
  receipts: readonly UnreadReceipts[],
  projectId: string,
  id: string,
  directOnly = false,
): number {
  let count = 0;
  for (const receipt of receipts) {
    if (receipt.projectId !== projectId) continue;
    for (const target of receipt.targets) {
      if (target.id !== id || target.gone) continue;
      count += target.ids.filter(
        (receiptId) =>
          !receipt.details?.some(
            (entry) => entry.id === receiptId && (directOnly || entry.gone),
          ),
      ).length;
    }
  }
  return count;
}

/** Templates are visible locally. Old membership receipts and vanished items
 * no longer contribute to navigation badges. */
export function navigationUnreadCount<Id extends string>(
  receipt: UnreadReceipts<Id> & { count: number },
): number {
  if (receipt.section === "members") return 0;
  const excluded = new Set([
    ...receipt.targets
      .filter((target) => target.kind === "templates" || target.gone)
      .flatMap((target) => target.ids),
    ...(receipt.details ?? [])
      .filter((detail) => detail.gone)
      .map((detail) => detail.id),
  ]);
  return receipt.count - excluded.size;
}

export function notificationDetails<Id extends string>(
  receipts: readonly UnreadReceipts<Id>[],
  projectId: string,
  section: string,
) {
  return receipts
    .filter(
      (receipt) =>
        receipt.projectId === projectId && receipt.section === section,
    )
    .flatMap((receipt) => receipt.details ?? [])
    .filter((entry) => !entry.gone);
}

/** Only acknowledge the actual row, never tasks or transactions on its parent. */
export function visibleReceiptIds<Id extends string>(
  receipts: readonly UnreadReceipts<Id>[],
  projectId: string,
  itemId: string,
  snapshot?: readonly string[],
): Id[] {
  return receipts.flatMap((section) => {
    if (section.projectId !== projectId) return [];
    const details = section.details ?? [];
    const direct = section.targets
      .filter((target) => target.id === itemId && !target.gone)
      .flatMap((target) => target.ids)
      .filter((id) => !details.some((detail) => detail.id === id));
    const rows = details
      .filter(
        (detail) =>
          detail.itemId === itemId &&
          !detail.gone &&
          (detail.reason === "file" || detail.reason === "spending"),
      )
      .map((detail) => detail.id);
    return [...direct, ...rows].filter(
      (id) => !snapshot || snapshot.includes(id),
    );
  });
}

export const SEEN_DELAY_MS = 1000;
