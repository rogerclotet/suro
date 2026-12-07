"use client";

import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import { useConvexAuth, useMutation } from "convex/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { adaptSpending } from "@/app/_data/spending";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { captureException } from "@/lib/error-reporting";
import {
  monthDailyAmounts,
  monthSpendingTotal,
} from "@/lib/expenses/month-totals";
import { useSoloExpenses } from "@/lib/queries/use-expenses";
import CreateSoloSpendingButton from "./create-solo-spending-button/create-solo-spending-button";
import MonetaryAmount from "./monetary-amount";
import SoloMonthChart from "./solo-month-chart";
import SoloSpendingLine from "./solo-spending-line";

function MonthCardHeading({
  period,
  month,
}: {
  period: string;
  month: string;
}) {
  return (
    <CardHeader className="gap-0.5 pb-2">
      <CardDescription className="text-xs leading-tight">
        {period}
      </CardDescription>
      <CardTitle className="text-sm leading-tight font-medium">
        {month}
      </CardTitle>
    </CardHeader>
  );
}

export default function SoloExpensesView({ projectId }: { projectId: string }) {
  const t = useTranslations("expenses");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const { isAuthenticated } = useConvexAuth();
  const solo = useSoloExpenses(projectId);
  const ensureSoloPot = useMutation(api.expenses.ensureSoloPot);
  const needsPot = solo?.potId === null;
  const [attempt, setAttempt] = useState(0);
  const [failedAttempt, setFailedAttempt] = useState<number>();

  useEffect(() => {
    if (!isAuthenticated || !needsPot) return;
    let active = true;
    void ensureSoloPot({ projectId: projectId as Id<"projects"> }).catch(
      (error: unknown) => {
        if (!active) return;
        captureException(error, { action: "ensure_solo_pot" });
        setFailedAttempt(attempt);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, ensureSoloPot, isAuthenticated, needsPot, projectId]);

  const spendings = useMemo(
    () => solo?.spendings.map(adaptSpending) ?? [],
    [solo?.spendings],
  );

  const thisMonthTotal = useMemo(
    () => monthSpendingTotal(spendings, 0),
    [spendings],
  );
  const lastMonthTotal = useMemo(
    () => monthSpendingTotal(spendings, -1),
    [spendings],
  );
  const thisMonthDaily = useMemo(
    () => monthDailyAmounts(spendings, 0),
    [spendings],
  );
  const lastMonthDaily = useMemo(
    () => monthDailyAmounts(spendings, -1),
    [spendings],
  );

  const thisMonthLabel = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString(locale, { month: "long", year: "numeric" });
  }, [locale]);

  const lastMonthLabel = useMemo(() => {
    const date = new Date();
    date.setMonth(date.getMonth() - 1);
    return date.toLocaleDateString(locale, { month: "long", year: "numeric" });
  }, [locale]);

  if (solo === undefined || solo === null) {
    return null;
  }

  const potId = solo.potId;
  const memberId = solo.memberId;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <MonthCardHeading
            period={t("soloThisMonth")}
            month={thisMonthLabel}
          />
          <CardContent>
            <MonetaryAmount
              amount={thisMonthTotal}
              currency="EUR"
              className="text-3xl font-semibold tabular-nums"
            />
          </CardContent>
        </Card>
        <Card>
          <MonthCardHeading
            period={t("soloLastMonth")}
            month={lastMonthLabel}
          />
          <CardContent>
            <MonetaryAmount
              amount={lastMonthTotal}
              currency="EUR"
              className="text-3xl font-semibold tabular-nums"
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <MonthCardHeading
            period={t("soloThisMonth")}
            month={thisMonthLabel}
          />
          <CardContent>
            <SoloMonthChart amounts={thisMonthDaily} monthOffset={0} />
          </CardContent>
        </Card>
        <Card>
          <MonthCardHeading
            period={t("soloLastMonth")}
            month={lastMonthLabel}
          />
          <CardContent>
            <SoloMonthChart amounts={lastMonthDaily} monthOffset={-1} />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{t("soloRecentSpendings")}</h2>
          {potId !== null ? (
            <CreateSoloSpendingButton potId={potId} memberId={memberId} />
          ) : null}
        </div>

        {potId === null ? (
          failedAttempt === attempt && (
            <div className="space-y-3 py-8 text-center">
              <p role="status" className="text-muted-foreground">
                {t("soloSetupFailed")}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAttempt((previous) => previous + 1)}
              >
                {tCommon("tryAgain")}
              </Button>
            </div>
          )
        ) : spendings.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">
            {t("soloNoSpendings")}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {spendings.map((spending) => (
              <SoloSpendingLine key={spending.id} spending={spending} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
