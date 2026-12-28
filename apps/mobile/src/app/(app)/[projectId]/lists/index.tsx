import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import { unreadItemCount } from "domain/notifications";
import { Stack, useRouter } from "expo-router";
import {
  Check,
  ChevronDown,
  ChevronRight,
  LayoutTemplate,
  ListChecks,
} from "lucide-react-native";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, ScrollView, SectionList, Switch, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { sectionHeaderBadges } from "@/components/header-badges";
import { UnreadDot } from "@/components/unread-badge";
import { useTranslations } from "@/i18n";
import {
  useNotificationDetails,
  useUnreadNotifications,
} from "@/lib/notifications";
import {
  useOfflineListsOverview,
  usePersistentQuery,
  useQueuedMutation,
} from "@/lib/offline";
import { useProjectId } from "@/lib/project-id";
import { useStable } from "@/lib/use-stable";
import { useTheme } from "@/theme";
import {
  Button,
  Fab,
  Field,
  Loading,
  Screen,
  Sheet,
  Text,
  useFabScroll,
} from "@/ui";

const COMPLETED_PAGE_SIZE = 5;

export default function ListsOverview() {
  const pid = useProjectId();
  const [completedLimit, setCompletedLimit] = useState(COMPLETED_PAGE_SIZE);
  const overview = useStable(useOfflineListsOverview(pid, completedLimit));
  const router = useRouter();
  const t = useTheme();
  const tl = useTranslations("mobile.lists");
  const [creating, setCreating] = useState(false);
  const fab = useFabScroll();
  const unread = useUnreadNotifications();
  const taskUpdates = useNotificationDetails(pid, "lists");
  const tn = useTranslations("notifications");

  const sections = useMemo(() => {
    if (!overview) {
      return [];
    }
    return [
      {
        key: "favorites",
        title: tl("sectionFavorites"),
        data: overview.active.filter((l) => l.favorite),
      },
      {
        key: "lists",
        title: tl("sectionLists"),
        data: overview.active.filter((l) => !l.favorite),
      },
      {
        key: "completed",
        title: tl("sectionCompleted"),
        data: overview.completed,
      },
    ].filter((section) => section.data.length > 0);
  }, [overview, tl]);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: tl("title"),
          ...sectionHeaderBadges("lists", {
            onPress: () => setCreating(true),
            label: tl("newList"),
          }),
        }}
      />
      {overview === undefined ? (
        <Loading />
      ) : (
        <SectionList
          sections={sections}
          onScroll={fab.onScroll}
          scrollEventThrottle={16}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 96 }}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={
            <View style={{ marginHorizontal: 16, gap: 8 }}>
              <NavButton
                icon={<ListChecks color={t.primary} size={18} />}
                label={tl("myTasks")}
                detail={
                  taskUpdates.length
                    ? tn("taskUpdates", { count: taskUpdates.length })
                    : undefined
                }
                onPress={() => router.push(`/${pid}/lists/tasks`)}
              />
              <NavButton
                icon={<LayoutTemplate color={t.primary} size={18} />}
                label={tl("templates")}
                onPress={() => router.push(`/${pid}/lists/templates`)}
              />
            </View>
          }
          ListEmptyComponent={
            <Text muted style={{ paddingVertical: 24, textAlign: "center" }}>
              {tl("empty")}
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text
              muted
              size={12}
              style={{
                paddingTop: 16,
                paddingBottom: 4,
                paddingHorizontal: 16,
                letterSpacing: 1,
              }}
            >
              {section.title.toUpperCase()}
            </Text>
          )}
          ItemSeparatorComponent={() => (
            <View
              style={{
                height: 1,
                marginHorizontal: 16,
                backgroundColor: t.border,
              }}
            />
          )}
          renderSectionFooter={({ section }) =>
            section.key === "completed" && overview.hasMoreCompleted ? (
              <Pressable
                onPress={() =>
                  setCompletedLimit((limit) => limit + COMPLETED_PAGE_SIZE)
                }
                accessibilityRole="button"
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingVertical: 12,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <ChevronDown color={t.muted} size={16} />
                <Text muted size={13} weight="700">
                  {tl("showMoreCompleted")}
                </Text>
              </Pressable>
            ) : null
          }
          renderItem={({ item }) => {
            const total = item.items.length;
            const done = item.items.filter((i) => i.completed).length;
            const pending = total - done;
            const completed = total > 0 && pending === 0;
            const changes = unreadItemCount(unread, pid, item._id, true);
            const taskChanges = taskUpdates.filter(
              (entry) => entry.parentId === item._id,
            ).length;
            return (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: `/${pid}/lists/${item._id}`,
                    params: { name: item.name },
                  })
                }
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  backgroundColor: pressed ? t.border : "transparent",
                })}
              >
                <View style={{ flex: 1 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {/* Done lists recede: muted name, faded marker. */}
                    <Text
                      size={16}
                      muted={completed}
                      weight={changes ? "700" : "400"}
                      style={{ flexShrink: 1 }}
                    >
                      {item.name}
                    </Text>
                    <UnreadDot
                      projectId={pid}
                      itemId={item._id}
                      count={changes}
                    />
                  </View>
                  {taskChanges > 0 && (
                    <Text size={12} weight="700" style={{ color: t.primary }}>
                      {tn("taskUpdates", { count: taskChanges })}
                    </Text>
                  )}
                  {item.description ? (
                    <Text
                      muted
                      size={13}
                      numberOfLines={1}
                      style={{ marginTop: 2 }}
                    >
                      {item.description}
                    </Text>
                  ) : null}
                </View>
                <ProgressRing done={done} pending={pending} total={total} />
              </Pressable>
            );
          }}
        />
      )}

      <Fab
        onPress={() => setCreating(true)}
        label={tl("newList")}
        extended={fab.extended}
      />
      <CreateListSheet
        visible={creating}
        projectId={pid}
        onClose={() => setCreating(false)}
      />
    </Screen>
  );
}

// Per-row completion ring (Reminders/Things-style): an empty track for an
// empty list, a primary arc that fills as items complete, and a solid disc
// with a check when everything is done. One ring per row is what marks each
// row as a checklist of its own — the screen reads as a list of lists. The
// pending count sits inside the ring so an arc-less ring still reads as a
// progress gauge rather than an unchecked checkbox.
function ProgressRing({
  done,
  pending,
  total,
}: {
  done: number;
  pending: number;
  total: number;
}) {
  const t = useTheme();
  const size = 30;
  const stroke = 3;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const complete = total > 0 && done === total;

  if (complete) {
    return (
      // Same footprint as the ring so the trailing column stays aligned.
      <View
        style={{
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* A bare muted check, faded so its 3px stroke carries the same
            visual weight as the row's muted text: settled, not highlighted. */}
        <Check color={t.muted} size={20} strokeWidth={3} opacity={0.6} />
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={t.border}
          strokeWidth={stroke}
          fill="none"
        />
        {done > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={t.primary}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circumference}`}
            strokeDashoffset={circumference * (1 - done / total)}
            // Start the arc at 12 o'clock instead of SVG's default 3 o'clock.
            rotation={-90}
            originX={size / 2}
            originY={size / 2}
          />
        ) : null}
      </Svg>
      {pending > 0 ? (
        // Two digits is all the ring fits; beyond that the gauge matters more
        // than the exact number.
        <Text muted size={12} weight="700">
          {pending > 99 ? "99" : pending}
        </Text>
      ) : null}
    </View>
  );
}

// A compact launcher row for a list subsection (templates). Deliberately
// distinct from the list rows below: bordered card, primary-tinted icon badge,
// and a trailing chevron that marks it as navigation rather than a list.
function NavButton({
  icon,
  label,
  detail,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  detail?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderColor: t.border,
        borderWidth: 1,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 12,
        backgroundColor: pressed ? t.border : t.card,
      })}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: `${t.primary}1a`,
        }}
      >
        {icon}
      </View>
      <Text size={15} weight="700" style={{ flex: 1 }}>
        {label}
      </Text>
      {detail && (
        <Text size={12} weight="700" style={{ color: t.primary }}>
          {detail}
        </Text>
      )}
      <ChevronRight color={t.muted} size={18} />
    </Pressable>
  );
}

function CreateListSheet({
  visible,
  projectId,
  onClose,
}: {
  visible: boolean;
  projectId: Id<"projects">;
  onClose: () => void;
}) {
  const templates = usePersistentQuery(api.templates.listByProject, {
    projectId,
  });
  const createList = useQueuedMutation("lists:create");
  const router = useRouter();
  const t = useTheme();
  const tl = useTranslations("mobile.lists");
  const tc = useTranslations("mobile.common");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<Id<"listTemplates">[]>([]);
  const [busy, setBusy] = useState(false);

  function toggleTemplate(id: Id<"listTemplates">) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    setBusy(true);
    try {
      const outcome = await createList({
        projectId,
        name: trimmed,
        description: description.trim() || undefined,
        templateIds: selected.length > 0 ? selected : undefined,
        taskMode: true,
      });
      setName("");
      setDescription("");
      setSelected([]);
      const listId =
        outcome.kind === "synced" ? outcome.value : outcome.localId;
      if (!listId) return;
      onClose();
      router.push({
        pathname: `/${projectId}/lists/${listId}`,
        params: { name: trimmed },
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text size={18} weight="700">
        {tl("newList")}
      </Text>
      <Field
        placeholder={tl("namePlaceholder")}
        value={name}
        onChangeText={setName}
        autoFocus
      />
      <Field
        placeholder={tl("descriptionPlaceholder")}
        value={description}
        onChangeText={setDescription}
        multiline
        textAlignVertical="top"
        style={{ minHeight: 88, paddingTop: 11 }}
      />
      {templates && templates.length > 0 ? (
        <>
          <Text muted size={13}>
            {tl("includeTemplates")}
          </Text>
          <ScrollView style={{ maxHeight: 200 }}>
            {templates.map((template) => (
              <View
                key={template._id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingVertical: 6,
                }}
              >
                <Switch
                  value={selected.includes(template._id)}
                  onValueChange={() => toggleTemplate(template._id)}
                  trackColor={{ true: t.primary, false: t.border }}
                />
                <Text style={{ flex: 1 }}>
                  {template.name} ({template.items.length})
                </Text>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      <Button
        title={busy ? tc("creating") : tl("createList")}
        disabled={busy || name.trim().length === 0}
        onPress={create}
      />
    </Sheet>
  );
}
