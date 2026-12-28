import { api } from "backend/convex/_generated/api";
import { Stack, useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { FileGallery } from "@/components/file-gallery";
import { SectionTitle } from "@/components/group-header";
import {
  headerBackAction,
  headerCreateAction,
} from "@/components/header-badges";
import { chooseAndUpload } from "@/components/upload-button";
import { useTranslations } from "@/i18n";
import {
  useMarkNotificationsSeen,
  useUnreadNotifications,
} from "@/lib/notifications";
import { usePersistentQuery } from "@/lib/offline";
import { useProjectId } from "@/lib/project-id";
import { useUploadFile } from "@/lib/use-upload-file";
import { Button, Fab, Loading, Screen, Text, useFabScroll } from "@/ui";

export default function Files() {
  const pid = useProjectId();
  const router = useRouter();
  const files = usePersistentQuery(api.files.listByProject, { projectId: pid });
  const tn = useTranslations("notifications");
  const markSeen = useMarkNotificationsSeen(pid);
  const ids =
    useUnreadNotifications().find(
      (section) => section.projectId === pid && section.section === "files",
    )?.ids ?? [];
  const { pickImage, pickDocument, pending } = useUploadFile(pid);
  const tFiles = useTranslations("mobile.files");
  const tc = useTranslations("mobile.common");
  const fab = useFabScroll();

  const onCreate = () =>
    chooseAndUpload(
      { pickImage, pickDocument },
      {
        title: tFiles("sharePrompt"),
        photo: tFiles("photo"),
        document: tFiles("document"),
        cancel: tc("cancel"),
      },
    );

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: tFiles("title"),
          headerTitle: () => <SectionTitle title={tFiles("title")} />,
          ...headerBackAction(() => router.back(), tc("back")),
          ...headerCreateAction({
            onPress: onCreate,
            label: tFiles("shareFiles"),
          }),
        }}
      />
      {files === undefined ? (
        <Loading />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
          onScroll={fab.onScroll}
          scrollEventThrottle={16}
        >
          {files.length === 0 && !pending ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}>
              <Text muted>{tFiles("empty")}</Text>
            </View>
          ) : (
            <FileGallery files={files} pending={pending} />
          )}

          {ids.length > 0 && (
            <Button
              title={tn("markAllSeen")}
              variant="ghost"
              onPress={() => void markSeen(ids)}
            />
          )}
        </ScrollView>
      )}
      <Fab
        onPress={onCreate}
        label={tFiles("shareFiles")}
        extended={fab.extended}
      />
    </Screen>
  );
}
