import { api } from "backend/convex/_generated/api";
import type { Id } from "backend/convex/_generated/dataModel";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { useTranslations } from "@/i18n";
import {
  clearPendingInvitation,
  invitationRoute,
  rememberPendingInvitation,
} from "@/lib/pending-invitation";
import { Button, Center, Loading, Screen, Text } from "@/ui";

/**
 * Deep-link target for an invite (suro://invitation/<projectId>/<inviteToken>),
 * also reachable from the in-app "Join a group" paste flow. Lives outside the
 * (app) group so it can prompt for login itself instead of being swallowed by
 * the auth redirect.
 */
export default function InvitationScreen() {
  const { projectId, inviteToken } = useLocalSearchParams<{
    projectId: string;
    inviteToken: string;
  }>();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const t = useTranslations("invitation");
  const router = useRouter();

  if (isLoading) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!isAuthenticated) {
    return (
      <Screen>
        <Center>
          <View style={{ gap: 16, padding: 24, alignItems: "center" }}>
            <Text size={18} weight="700" style={{ textAlign: "center" }}>
              {t("loginPrompt")}
            </Text>
            <Button
              title={t("accept")}
              onPress={() => {
                // Login returns here once signed in, instead of dropping the
                // invite on the groups list.
                rememberPendingInvitation(
                  invitationRoute(projectId, inviteToken),
                );
                router.replace("/login");
              }}
            />
          </View>
        </Center>
      </Screen>
    );
  }
  return (
    <Invite projectId={projectId as Id<"projects">} inviteToken={inviteToken} />
  );
}

function Invite({
  projectId,
  inviteToken,
}: {
  projectId: Id<"projects">;
  inviteToken: string;
}) {
  const preview = useQuery(api.projects.getByInvite, {
    projectId,
    inviteToken,
  });
  const acceptInvite = useMutation(api.projects.acceptInvite);
  const t = useTranslations("invitation");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [joining, setJoining] = useState(false);

  // Showing this screen signed in is the resume: a later sign-in must not be
  // sent back to an invitation that was already presented.
  useEffect(() => {
    clearPendingInvitation();
  }, []);

  if (preview === undefined) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (preview === null) {
    return (
      <Screen>
        <Center>
          <Text size={18} weight="700">
            {t("invalidTitle")}
          </Text>
        </Center>
      </Screen>
    );
  }

  async function join() {
    setJoining(true);
    try {
      await acceptInvite({ projectId, inviteToken });
      router.replace(`/${projectId}/home`);
    } catch {
      setJoining(false);
      Alert.alert(t("acceptError"));
    }
  }

  return (
    <Screen>
      {/* No header above this route (it sits outside (app)), so the content
          has to clear the status bar and home indicator itself. */}
      <View
        style={{
          flex: 1,
          padding: 24,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
          gap: 24,
        }}
      >
        <View style={{ alignItems: "center", gap: 12, paddingTop: 24 }}>
          <Avatar
            kind="group"
            name={preview.name}
            image={preview.image}
            color={preview.color}
            size={72}
          />
          <Text size={24} weight="700">
            {preview.name}
          </Text>
        </View>
        <View style={{ gap: 10 }}>
          <Text muted>{t("participants")}</Text>
          {preview.members.map((member) => (
            <View
              key={member._id}
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Avatar
                kind="user"
                name={member.name}
                image={member.image}
                color={member.avatarColor}
                size={28}
              />
              <Text>{member.name ?? ""}</Text>
            </View>
          ))}
        </View>
        <View style={{ marginTop: "auto" }}>
          <Button title={t("accept")} onPress={join} disabled={joining} />
        </View>
      </View>
    </Screen>
  );
}
