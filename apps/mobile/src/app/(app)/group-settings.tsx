import { api } from "backend/convex/_generated/api";
import type { Doc, Id } from "backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { File, UploadType } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Camera, Check, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, ScrollView, Share, View } from "react-native";
import { Avatar } from "@/components/avatar";
import { useLocale, useTranslations } from "@/i18n";
import {
  CATPPUCCIN_COLOR_KEYS,
  CATPPUCCIN_COLORS,
} from "@/lib/catppuccin-colors";
import { localizeGroupPath } from "@/lib/group-paths";
import { usePersistentQuery } from "@/lib/offline";
import { webUrl } from "@/lib/urls";
import { useTheme } from "@/theme";
import { Button, Field, Loading, Screen, Sheet, Text } from "@/ui";

/** Group settings, with administration reserved for the group's creator. */
export default function GroupSettings() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const tr = useTranslations("mobile.groups");
  const projects = usePersistentQuery(api.projects.listMineDetailed);
  const project = projects?.find((p) => p._id === projectId);
  const me = usePersistentQuery(api.users.me);
  const loading = projects === undefined || me === undefined;
  const isCreator = !!project && !!me && project.createdBy === me._id;
  if (!loading && !project) return <Redirect href="/groups" />;

  return (
    <Screen>
      <Stack.Screen options={{ title: tr("manageGroup") }} />
      {loading ? (
        <Loading />
      ) : !project ? null : (
        <ManageGroup
          project={project}
          isCreator={isCreator}
          members={project.members}
        />
      )}
    </Screen>
  );
}

function ManageGroup({
  project,
  isCreator,
  members,
}: {
  project: Doc<"projects">;
  isCreator: boolean;
  members: GroupMember[];
}) {
  const t = useTranslations("groups");
  const tc = useTranslations("mobile.common");
  const locale = useLocale();
  const router = useRouter();
  const leave = useMutation(api.projects.leave);

  async function shareInvite() {
    // Share a localized https URL: anyone without the app lands on the web
    // invitation page in their language, and the app opens it directly via
    // Universal Links / App Links when installed (app/+native-intent maps it
    // back to the in-app invitation screen).
    const link = webUrl(
      localizeGroupPath(
        `/groups/${project._id}/invitation/${project.inviteToken}`,
        locale,
      ),
    );
    await Share.share({
      title: t("inviteTitle"),
      message: `${t("inviteDescription")}\n${link}`,
      url: link,
    });
  }

  async function leaveGroup() {
    try {
      await leave({ projectId: project._id });
      // The group we were viewing is gone. Return to the groups list.
      router.dismissTo("/groups");
    } catch {
      Alert.alert(t("leaveError"));
    }
  }

  function confirmLeave() {
    Alert.alert(
      t("leaveConfirmTitle"),
      t("leaveConfirmDescription", { name: project.name }),
      [
        { text: tc("cancel"), style: "cancel" },
        {
          text: t("leave"),
          style: "destructive",
          onPress: () => void leaveGroup(),
        },
      ],
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 28 }}>
      {isCreator ? <Editor project={project} /> : null}

      <View style={{ gap: 8 }}>
        <Text size={16} weight="700">
          {t("inviteTitle")}
        </Text>
        <Text muted>{t("inviteDescription")}</Text>
        <Button title={t("share")} onPress={shareInvite} />
      </View>

      <GroupMembers project={project} members={members} isCreator={isCreator} />
      {isCreator ? (
        <DeleteGroup project={project} />
      ) : (
        <View style={{ gap: 8 }}>
          <Button
            title={t("leaveConfirmTitle")}
            variant="ghost"
            onPress={confirmLeave}
          />
        </View>
      )}
    </ScrollView>
  );
}

type GroupMember = FunctionReturnType<typeof api.projects.members>[number];

function GroupMembers({
  project,
  members,
  isCreator,
}: {
  project: Doc<"projects">;
  members: GroupMember[];
  isCreator: boolean;
}) {
  const t = useTranslations("groups");
  const tc = useTranslations("mobile.common");
  const theme = useTheme();
  const remove = useMutation(api.projects.removeMember);
  const [busy, setBusy] = useState(false);
  async function removeMember(userId: Id<"users">) {
    if (busy) return;
    setBusy(true);
    try {
      await remove({ projectId: project._id, userId });
    } catch {
      Alert.alert(t("removeMemberError"));
    } finally {
      setBusy(false);
    }
  }
  function confirm(member: GroupMember) {
    Alert.alert(
      t("removeMember"),
      t("removeMemberDescription", { name: member.name ?? t("unnamedMember") }),
      [
        { text: tc("cancel"), style: "cancel" },
        {
          text: t("removeMember"),
          style: "destructive",
          onPress: () => void removeMember(member._id),
        },
      ],
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Text size={16} weight="700">
        {t("membersTitle")}
      </Text>
      {members.map((member) => (
        <View
          key={member._id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Avatar
            kind="user"
            name={member.name}
            image={member.image}
            color={member.avatarColor}
            size={34}
          />
          <Text style={{ flex: 1 }}>{member.name ?? t("unnamedMember")}</Text>
          {member._id === project.createdBy ? (
            <Text muted size={12}>
              {t("administrator")}
            </Text>
          ) : isCreator ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("removeMemberLabel", {
                name: member.name ?? t("unnamedMember"),
              })}
              disabled={busy}
              onPress={() => confirm(member)}
              style={{ padding: 10, opacity: busy ? 0.5 : 1 }}
            >
              <Trash2 size={20} color={theme.danger} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function DeleteGroup({ project }: { project: Doc<"projects"> }) {
  const t = useTranslations("groups");
  const tc = useTranslations("mobile.common");
  const router = useRouter();
  const remove = useMutation(api.projects.remove);
  const [open, setOpen] = useState(false);
  const [confirmationName, setConfirmationName] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  async function confirm() {
    if (busy || confirmationName !== project.name) return;
    setBusy(true);
    try {
      await remove({ projectId: project._id, confirmationName });
      setDeleted(true);
      setOpen(false);
    } catch {
      Alert.alert(t("deleteError"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        title={t("deleteConfirmTitle")}
        variant="danger"
        onPress={() => {
          setConfirmationName("");
          setOpen(true);
        }}
      />
      <Sheet
        visible={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        onClosed={() => {
          if (deleted) router.dismissTo("/groups");
        }}
      >
        <View style={{ padding: 20, gap: 16 }}>
          <Text size={22} weight="700">
            {t("deleteConfirmTitle")}
          </Text>
          <Text muted>{t("deleteDataWarning")}</Text>
          <Text>{t("deleteNameInstruction", { name: project.name })}</Text>
          <Field
            accessibilityLabel={t("deleteNameLabel")}
            value={confirmationName}
            onChangeText={setConfirmationName}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            editable={!busy}
            onSubmitEditing={() => void confirm()}
          />
          <Button
            title={busy ? t("working") : t("deleteConfirmTitle")}
            variant="danger"
            disabled={busy || confirmationName !== project.name}
            onPress={() => void confirm()}
          />
          <Button
            title={tc("cancel")}
            variant="ghost"
            disabled={busy}
            onPress={() => setOpen(false)}
          />
        </View>
      </Sheet>
    </>
  );
}

function Editor({ project }: { project: Doc<"projects"> }) {
  const t = useTranslations("groups");
  const theme = useTheme();
  const update = useMutation(api.projects.update);

  const [name, setName] = useState(project.name);
  const [savingName, setSavingName] = useState(false);

  const trimmedName = name.trim();
  const nameDirty = trimmedName !== project.name.trim();
  const nameValid = trimmedName.length > 0;

  async function saveName() {
    if (!nameDirty || !nameValid) {
      return;
    }
    setSavingName(true);
    try {
      await update({ projectId: project._id, name: trimmedName });
    } catch {
      Alert.alert(t("editError"));
    } finally {
      setSavingName(false);
    }
  }

  async function selectColor(color: string) {
    if (color === project.color) {
      return;
    }
    try {
      await update({ projectId: project._id, color });
    } catch {
      Alert.alert(t("editError"));
    }
  }

  return (
    <>
      <View style={{ gap: 8 }}>
        <Text size={16} weight="700">
          {t("groupImage")}
        </Text>
        <GroupImage project={project} />
      </View>

      <View style={{ gap: 8 }}>
        <Text size={16} weight="700">
          {t("name")}
        </Text>
        <Field
          value={name}
          onChangeText={setName}
          placeholder={t("namePlaceholder")}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={saveName}
        />
        {nameDirty ? (
          <Button
            title={savingName ? t("saving") : t("save")}
            onPress={saveName}
            disabled={savingName || !nameValid}
          />
        ) : null}
      </View>

      <View style={{ gap: 8 }}>
        <Text size={16} weight="700">
          {t("color")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {CATPPUCCIN_COLOR_KEYS.map((key) => {
            const swatch = CATPPUCCIN_COLORS[key];
            const selected = project.color === key;
            return (
              <Pressable
                key={key}
                onPress={() => selectColor(key)}
                accessibilityRole="button"
                accessibilityLabel={key}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: swatch.bg,
                  borderWidth: selected ? 2 : 0,
                  borderColor: theme.text,
                }}
              >
                {selected ? <Check color={swatch.fg} size={18} /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );
}

/**
 * Creator-only group picture editor. Mirrors the profile avatar flow: pick from
 * the photo library, stream the bytes natively to a Convex upload URL, then
 * persist the storage id. Creator-only access is enforced server-side in the
 * `projects` mutations; this section only renders inside the creator `Editor`.
 */
function GroupImage({ project }: { project: Doc<"projects"> }) {
  const t = useTranslations("groups");
  const generateUploadUrl = useMutation(api.projects.generateImageUploadUrl);
  const setImage = useMutation(api.projects.setImage);
  const removeImage = useMutation(api.projects.removeImage);
  const [busy, setBusy] = useState(false);

  async function changeImage() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t("imagePermissionTitle"), t("imagePermissionBody"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) {
      return;
    }
    setBusy(true);
    try {
      const postUrl = await generateUploadUrl({ projectId: project._id });
      // RN's fetch can't turn a file:// URI into a Blob, so stream the bytes
      // natively (same as the profile avatar upload).
      const res = await new File(asset.uri).upload(postUrl, {
        httpMethod: "POST",
        uploadType: UploadType.BINARY_CONTENT,
        headers: { "Content-Type": asset.mimeType ?? "image/jpeg" },
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Upload failed (${res.status})`);
      }
      const { storageId } = JSON.parse(res.body) as { storageId: string };
      await setImage({
        projectId: project._id,
        storageId: storageId as Id<"_storage">,
      });
    } catch {
      Alert.alert(t("imageError"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await removeImage({ projectId: project._id });
    } catch {
      Alert.alert(t("imageError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ alignItems: "center", gap: 12 }}>
      <Avatar
        kind="group"
        name={project.name}
        image={project.image}
        color={project.color}
        size={96}
        onPress={busy ? undefined : changeImage}
        accessibilityLabel={t("changeImage")}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        <ImageAction
          icon={Camera}
          label={busy ? t("saving") : t("changeImage")}
          onPress={changeImage}
          disabled={busy}
        />
        {project.image ? (
          <ImageAction
            icon={Trash2}
            label={t("removeImage")}
            onPress={() => void remove()}
            disabled={busy}
          />
        ) : null}
      </View>
    </View>
  );
}

function ImageAction({
  icon: Icon,
  label,
  onPress,
  disabled,
}: {
  icon: typeof Camera;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <Icon color={theme.primary} size={16} />
      <Text size={14} style={{ color: theme.primary }}>
        {label}
      </Text>
    </Pressable>
  );
}
