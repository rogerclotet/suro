import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import {
  createSettlementDraft,
  selectedSettlementPayments,
  settlementPaymentKey,
  settlementProposalsMatch,
  toggleSettlementPayment,
} from "domain/expenses";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ellipsis, Trash2 } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Alert, Dimensions, Pressable, ScrollView, View } from "react-native";
import { Avatar } from "@/components/avatar";
import { headerCreateAction } from "@/components/header-badges";
import { UnreadDot } from "@/components/unread-badge";
import { useLocale, useTranslations } from "@/i18n";
import { useTimeAgo } from "@/lib/datetime";
import { formatMoney, parseMoney } from "@/lib/money";
import {
  useMarkNotificationsSeen,
  useNotificationDetails,
} from "@/lib/notifications";
import {
  useOfflineGetPot,
  usePersistentQuery,
  useQueuedMutation,
} from "@/lib/offline";
import { useProjectId } from "@/lib/project-id";
import { useTheme } from "@/theme";
import {
  Button,
  Card,
  Fab,
  Field,
  Loading,
  Screen,
  Sheet,
  Text,
  useFabScroll,
} from "@/ui";

type Pot = NonNullable<FunctionReturnType<typeof api.expenses.getPot>>;
type Member = Pot["members"][number];
type LoadedMember = Member & { _id: Id<"users"> };
type Spending = Pot["spendings"][number];

const SCREEN_HEIGHT = Dimensions.get("window").height;
const OWES_COLOR = "#e64553";
const BAR_WIDTH = 150;
const HOUR_MS = 60 * 60_000;
const WEEK_MS = 7 * 24 * HOUR_MS;

function loadedMembers(members: Member[]): LoadedMember[] {
  return members.filter((m): m is LoadedMember => m._id !== null);
}

/**
 * Relative time pinned with an absolute timestamp for the hour/day range —
 * mirrors the web app's spending line ("fa 4 dies (10:42 del 31 de maig…)").
 * Reuses `useTimeAgo` for the relative part because iOS Hermes ships no
 * `Intl.RelativeTimeFormat`.
 */
function useSpendingWhen(): (epochMs: number) => string {
  const timeAgo = useTimeAgo();
  const locale = useLocale();
  const te = useTranslations("expenses");
  return (epochMs) => {
    const relative = timeAgo(epochMs);
    const diff = Date.now() - epochMs;
    // Minutes are unambiguous and week-plus already resolves to a date, so the
    // absolute timestamp only adds value in between.
    if (diff < HOUR_MS || diff >= WEEK_MS) {
      return relative;
    }
    const date = new Date(epochMs);
    const time = date.toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const isToday = date.toDateString() === new Date().toDateString();
    const stamp = isToday
      ? te("spendingTimestampToday", { time })
      : te("spendingTimestampDate", {
          time,
          date: date.toLocaleDateString(locale, {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
        });
    return `${relative} (${stamp})`;
  };
}

/**
 * A member's balance as a two-sided bar, like the web app: debtors fill red to
 * the left of centre, creditors green to the right, each proportional to the
 * largest absolute balance in the pot, with the signed amount in a pill.
 */
function BalanceBar({ amount, maxAbs }: { amount: number; maxAbs: number }) {
  const t = useTheme();
  const percent = maxAbs === 0 ? 0 : Math.abs(amount) / maxAbs;
  const positive = Math.round(amount) >= 0;
  const fill = `${percent * 50}%` as const;
  return (
    <View
      style={{
        width: BAR_WIDTH,
        height: 34,
        borderRadius: 10,
        overflow: "hidden",
        backgroundColor: t.inputBg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {percent > 0 ? (
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            width: fill,
            backgroundColor: positive ? t.primary : OWES_COLOR,
            ...(positive ? { left: "50%" } : { right: "50%" }),
          }}
        />
      ) : null}
      <View
        style={{
          backgroundColor: t.text,
          borderRadius: 999,
          paddingHorizontal: 8,
          paddingVertical: 2,
        }}
      >
        <Text size={13} weight="700" style={{ color: t.bg }}>
          {formatMoney(maxAbs === 0 ? 0 : amount)}
        </Text>
      </View>
    </View>
  );
}

/**
 * One spending rendered as a sentence ("**Bob** paid **30€** for Dinner …"),
 * mirroring the web app's bulleted transaction log.
 */
function SpendingLine({
  spending,
  isNew,
}: {
  spending: Spending;
  isNew: boolean;
}) {
  const tc = useTranslations("mobile.common");
  const te = useTranslations("expenses");
  const when = useSpendingWhen();
  const projectId = useProjectId();
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Text muted style={{ lineHeight: 21 }}>
        {"•"}
      </Text>
      <Text selectable muted size={14} style={{ flex: 1, lineHeight: 21 }}>
        <Text size={14} weight="700">
          {spending.fromName ?? tc("someone")}
        </Text>{" "}
        {te("spendingPaid")}{" "}
        <Text size={14} weight="700">
          {formatMoney(spending.amount, spending.currency)}
        </Text>
        {spending.to ? (
          <>
            {" "}
            {te("spendingTo")}{" "}
            <Text size={14} weight="700">
              {spending.toName ?? tc("someone")}
            </Text>
          </>
        ) : null}
        {spending.description ? (
          <>
            {" "}
            {te("spendingFor")} <Text size={14}>{spending.description}</Text>
          </>
        ) : null}{" "}
        {when(spending.createdAt ?? spending._creationTime)}
      </Text>
      <UnreadDot
        projectId={projectId}
        itemId={spending._id}
        count={isNew ? 1 : 0}
      />
    </View>
  );
}

export default function PotDetail() {
  const { potId } = useLocalSearchParams<{ potId: string }>();
  const id = potId as Id<"pots">;
  const pot = useOfflineGetPot(id);
  const projectId = useProjectId();
  const tn = useTranslations("notifications");
  const markSeen = useMarkNotificationsSeen(projectId);
  const pending = useNotificationDetails(projectId, "expenses").filter(
    (entry) => entry.parentId === potId,
  );
  const newItems = new Set(pending.map((entry) => entry.itemId));
  const deletePot = useQueuedMutation("expenses:deletePot");
  const router = useRouter();
  const t = useTheme();
  const tExp = useTranslations("mobile.expenses");
  const tc = useTranslations("mobile.common");
  const timeAgo = useTimeAgo();
  const [adding, setAdding] = useState(false);
  const fab = useFabScroll();
  const [settling, setSettling] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  // `null` means the pot no longer exists (deleted here or from another
  // client): leave the detail screen instead of re-querying a deleted pot,
  // which would surface a "Pot not found" server error.
  useEffect(() => {
    if (pot === null && router.canGoBack()) {
      router.back();
    }
  }, [pot, router]);

  if (pot === undefined || pot === null) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  // Only settled or not-yet-started (no spendings) pots can be removed, so an
  // in-progress pot's recorded expenses can't be lost. Mirrors the backend.
  const deletable = pot.settledAt != null || pot.spendings.length === 0;

  const confirmDelete = () => {
    Alert.alert(
      tExp("deletePot"),
      tExp("deletePotMessage", { name: pot.name }),
      [
        { text: tc("cancel"), style: "cancel" },
        {
          text: tc("delete"),
          style: "destructive",
          onPress: () => {
            setOptionsOpen(false);
            void deletePot({ potId: id }).then(() => router.back());
          },
        },
      ],
    );
  };

  const maxAbs = Math.max(
    0,
    ...pot.balances.map((entry) => Math.abs(entry.amount)),
  );

  // Direct transfers (`to` set — single-recipient spendings and settle-up
  // payments) move money between members rather than spending new money.
  const totalSpent = pot.spendings.reduce(
    (sum, s) => (s.to ? sum : sum + s.amount),
    0,
  );
  const averagePerPerson =
    pot.members.length > 0 ? Math.round(totalSpent / pot.members.length) : 0;

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: pot.name,
          ...headerCreateAction(
            {
              onPress: () => setAdding(true),
              label: tExp("newSpending"),
            },
            [
              {
                icon: Ellipsis,
                onPress: () => setOptionsOpen(true),
                label: tExp("potOptions"),
              },
            ],
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        onScroll={fab.onScroll}
        scrollEventThrottle={16}
      >
        <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
          <View style={{ flex: 1 }}>
            <Card>
              <View style={{ gap: 8 }}>
                <Text muted size={12} style={{ letterSpacing: 1 }}>
                  {tExp("totalSpent").toUpperCase()}
                </Text>
                <Text selectable size={28} weight="700">
                  {formatMoney(totalSpent)}
                </Text>
              </View>
            </Card>
          </View>
          <View style={{ flex: 1 }}>
            <Card>
              <View style={{ gap: 8 }}>
                <Text muted size={12} style={{ letterSpacing: 1 }}>
                  {tExp("averagePerPerson").toUpperCase()}
                </Text>
                <Text selectable size={28} weight="700">
                  {formatMoney(averagePerPerson)}
                </Text>
              </View>
            </Card>
          </View>
        </View>

        {pot.settledAt ? (
          <Text
            size={13}
            weight="700"
            style={{
              alignSelf: "flex-start",
              color: t.muted,
              borderWidth: 1,
              borderColor: t.border,
              borderRadius: 8,
              paddingHorizontal: 8,
              paddingVertical: 2,
              marginBottom: 12,
            }}
          >
            {tExp("settledAgo", { time: timeAgo(pot.settledAt) })}
          </Text>
        ) : null}

        {/* Two-sided balance bars: red left for debtors, green right for
            creditors, each scaled to the pot's largest absolute balance. */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingBottom: 6,
            borderBottomWidth: 1,
            borderBottomColor: t.border,
          }}
        >
          <Text muted size={12} style={{ flex: 1, letterSpacing: 1 }}>
            {tc("member")}
          </Text>
          <Text muted size={12} style={{ letterSpacing: 1 }}>
            {tExp("balances")}
          </Text>
        </View>
        {pot.balances.map((entry, index) => (
          <View
            key={entry.user._id ?? entry.user.name}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingVertical: 10,
              borderBottomWidth: index < pot.balances.length - 1 ? 1 : 0,
              borderBottomColor: t.border,
            }}
          >
            <Avatar
              kind="user"
              name={entry.user.name}
              image={entry.user.image}
              color={entry.user.avatarColor}
              size={28}
            />
            <Text style={{ flex: 1 }} numberOfLines={1}>
              {entry.user.name ?? tc("member")}
            </Text>
            <BalanceBar amount={entry.amount} maxAbs={maxAbs} />
          </View>
        ))}

        {pot.settlements.length > 0 ? (
          <Button
            title={tExp("settleUp")}
            variant="ghost"
            onPress={() => setSettling(true)}
          />
        ) : null}

        <Text
          muted
          size={12}
          style={{ letterSpacing: 1, marginTop: 20, marginBottom: 8 }}
        >
          {tExp("spendings")}
        </Text>

        {pot.spendings.length === 0 ? (
          <Text muted style={{ fontStyle: "italic", paddingVertical: 8 }}>
            {tExp("noSpendings")}
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {pot.spendings.map((spending) => (
              <SpendingLine
                key={spending._id}
                spending={spending}
                isNew={newItems.has(spending._id)}
              />
            ))}
          </View>
        )}

        {pending.length > 0 && (
          <Button
            title={tn("markAllSeen")}
            variant="ghost"
            onPress={() => void markSeen(pending.map((entry) => entry.id))}
          />
        )}
      </ScrollView>

      <Fab
        onPress={() => setAdding(true)}
        label={tExp("newSpending")}
        extended={fab.extended}
      />
      <AddSpendingSheet
        visible={adding}
        pot={pot}
        onClose={() => setAdding(false)}
      />
      {settling && (
        <SettleSheet
          key={pot._id}
          visible={settling}
          pot={pot}
          onClose={() => setSettling(false)}
        />
      )}

      <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)}>
        <Text size={18} weight="700">
          {tExp("potOptions")}
        </Text>
        <Pressable
          onPress={confirmDelete}
          disabled={!deletable}
          accessibilityRole="button"
          accessibilityLabel={tExp("deletePot")}
          accessibilityState={{ disabled: !deletable }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingVertical: 10,
            opacity: deletable ? (pressed ? 0.6 : 1) : 0.4,
          })}
        >
          <Trash2 color={t.danger} size={20} />
          <Text size={16} style={{ color: t.danger }}>
            {tExp("deletePot")}
          </Text>
        </Pressable>
        {/* In-progress pots can't be deleted; explain why the action is off. */}
        {deletable ? null : (
          <Text muted size={13}>
            {tExp("cantDeletePot")}
          </Text>
        )}
      </Sheet>
    </Screen>
  );
}

function MemberChip({
  label,
  member,
  selected,
  onPress,
}: {
  label?: string;
  member?: LoadedMember;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const tc = useTranslations("mobile.common");
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderWidth: 1,
        borderColor: selected ? t.primary : t.border,
        backgroundColor: selected ? t.inputBg : "transparent",
        borderRadius: 999,
        paddingVertical: 6,
        paddingHorizontal: 10,
      }}
    >
      {member ? (
        <Avatar
          kind="user"
          name={member.name}
          image={member.image}
          color={member.avatarColor}
          size={20}
        />
      ) : null}
      <Text size={14} style={{ color: selected ? t.primary : t.text }}>
        {member ? (member.name ?? tc("member")) : label}
      </Text>
    </Pressable>
  );
}

function AddSpendingSheet({
  visible,
  pot,
  onClose,
}: {
  visible: boolean;
  pot: Pot;
  onClose: () => void;
}) {
  const me = usePersistentQuery(api.users.me);
  const createSpending = useQueuedMutation("expenses:createSpending");
  const members = useMemo(() => loadedMembers(pot.members), [pot.members]);
  const tExp = useTranslations("mobile.expenses");

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [fromOverride, setFromOverride] = useState<Id<"users"> | null>(null);
  // `to === null` means split equally among everyone.
  const [to, setTo] = useState<Id<"users"> | null>(null);
  const [busy, setBusy] = useState(false);

  const defaultPayer =
    me && members.some((m) => m._id === me._id)
      ? me._id
      : (members[0]?._id ?? null);
  const from = fromOverride ?? defaultPayer;
  const cents = parseMoney(amount);
  const valid = cents !== null && from !== null && to !== from;

  async function submit() {
    if (!valid || from === null || cents === null) {
      return;
    }
    setBusy(true);
    try {
      await createSpending({
        potId: pot._id,
        amount: cents,
        description: description.trim() || undefined,
        from,
        to: to ?? undefined,
      });
      setAmount("");
      setDescription("");
      setFromOverride(null);
      setTo(null);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView
        style={{ maxHeight: SCREEN_HEIGHT * 0.72 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12 }}
      >
        <Text size={18} weight="700">
          {tExp("newSpending")}
        </Text>
        <Field
          placeholder={tExp("amountPlaceholder")}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          autoFocus
        />
        <Field
          placeholder={tExp("descriptionPlaceholder")}
          value={description}
          onChangeText={setDescription}
        />

        <Text muted size={13}>
          {tExp("paidBy")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {members.map((member) => (
            <MemberChip
              key={member._id}
              member={member}
              selected={from === member._id}
              onPress={() => setFromOverride(member._id)}
            />
          ))}
        </View>

        <Text muted size={13}>
          {tExp("forLabel")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <MemberChip
            label={tExp("everyoneSplit")}
            selected={to === null}
            onPress={() => setTo(null)}
          />
          {members
            .filter((member) => member._id !== from)
            .map((member) => (
              <MemberChip
                key={member._id}
                member={member}
                selected={to === member._id}
                onPress={() => setTo(member._id)}
              />
            ))}
        </View>

        <Button
          title={busy ? tExp("adding") : tExp("addSpending")}
          disabled={busy || !valid}
          onPress={submit}
        />
      </ScrollView>
    </Sheet>
  );
}

function SettleSheet({
  visible,
  pot,
  onClose,
}: {
  visible: boolean;
  pot: Pot;
  onClose: () => void;
}) {
  const settlePayments = useQueuedMutation("expenses:settlePayments");
  const t = useTheme();
  const tExp = useTranslations("mobile.expenses");
  const tc = useTranslations("mobile.common");
  const [draft, setDraft] = useState(() =>
    createSettlementDraft(pot.settlements),
  );
  const [busy, setBusy] = useState(false);
  const stale = !settlementProposalsMatch(draft.reviewed, pot.settlements);
  const selected = selectedSettlementPayments(draft);

  async function submit() {
    if (busy || stale) return;
    const payments = selected.map((p) => ({
      from: p.from,
      to: p.to,
      amount: p.amount,
    }));
    if (payments.length === 0) {
      return;
    }
    setBusy(true);
    try {
      await settlePayments({
        potId: pot._id,
        payments,
        reviewedPayments: draft.reviewed.map((p) => ({
          from: p.from,
          to: p.to,
          amount: p.amount,
        })),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const selectedCount = selected.length;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text size={18} weight="700">
        {tExp("settleUp")}
      </Text>
      {stale && (
        <View style={{ gap: 8 }}>
          <Text>{tExp("settlementChanged")}</Text>
          <Button
            title={tExp("reviewSettlement")}
            disabled={busy}
            onPress={() => setDraft(createSettlementDraft(pot.settlements))}
          />
        </View>
      )}
      {draft.reviewed.length === 0 ? (
        <Text muted>{tExp("everyoneSettled")}</Text>
      ) : (
        <>
          <ScrollView
            style={{ maxHeight: 320 }}
            contentContainerStyle={{ gap: 8 }}
          >
            {draft.reviewed.map((payment) => {
              const on = draft.selectedKeys.has(settlementPaymentKey(payment));
              return (
                <Pressable
                  key={settlementPaymentKey(payment)}
                  disabled={busy || stale}
                  onPress={() =>
                    setDraft(toggleSettlementPayment(draft, payment))
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    borderWidth: 1,
                    borderColor: on ? t.primary : t.border,
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <Text style={{ flex: 1 }}>
                    {payment.fromName ?? tc("someone")} →{" "}
                    {payment.toName ?? tc("someone")}
                  </Text>
                  <Text weight="700">{formatMoney(payment.amount)}</Text>
                  <Text
                    weight="700"
                    style={{ color: on ? t.primary : t.muted }}
                  >
                    {on ? "✓" : "○"}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Button
            title={
              busy
                ? tExp("settling")
                : tExp("recordPayments", { count: selectedCount })
            }
            disabled={busy || stale || selectedCount === 0}
            onPress={submit}
          />
        </>
      )}
    </Sheet>
  );
}
