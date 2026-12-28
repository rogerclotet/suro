"use client";

import { useTranslations } from "next-intl";
import type { Spending } from "@/app/_data/spending";
import { Button } from "@/components/ui/button";
import { UnreadDot } from "@/components/unread-badge";
import {
  useMarkNotificationsSeen,
  useNotificationDetails,
} from "@/lib/queries/use-notifications";
import SpendingLine from "./spending-line";

export default function SpendingsList({
  spendings,
  projectId,
  potId,
}: {
  spendings: Spending[];
  projectId: string;
  potId: string;
}) {
  const t = useTranslations("notifications");
  const markSeen = useMarkNotificationsSeen(projectId);
  const pending = useNotificationDetails(projectId, "expenses").filter(
    (entry) => entry.parentId === potId,
  );
  const newItems = new Set(pending.map((entry) => entry.itemId));
  if (spendings.length === 0) {
    return (
      <p className="text-muted-foreground italic">{t("noTransactions")}</p>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="list-disc space-y-2 pl-6">
        {spendings.map((spending) => (
          <li key={spending.id}>
            <UnreadDot
              projectId={projectId}
              itemId={spending.id}
              count={newItems.has(spending.id) ? 1 : 0}
            />{" "}
            <SpendingLine spending={spending} />
          </li>
        ))}
      </ul>
      {pending.length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void markSeen(pending.map((entry) => entry.id))}
        >
          {t("markAllSeen")}
        </Button>
      )}
    </div>
  );
}
