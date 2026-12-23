import { api } from "backend/convex/_generated/api";
import { Stack, useRouter } from "expo-router";
import { MessageSquarePlus, Plus } from "lucide-react-native";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Avatar, HEADER_AVATAR_SIZE } from "@/components/avatar";
import { GroupsScreenContent } from "@/components/group-switcher";
import { headerCreateAction } from "@/components/header-badges";
import { useTranslations } from "@/i18n";
import { useFeedback } from "@/lib/feedback-state";
import { usePersistentQuery } from "@/lib/offline";
import { useTheme } from "@/theme";
import { HEADER_BUTTON_INSET, Screen, Text } from "@/ui";

export default function GroupsScreen() {
  const me = usePersistentQuery(api.users.me);
  const router = useRouter();
  const tProfile = useTranslations("mobile.profile");
  const tNav = useTranslations("nav");
  const tGroups = useTranslations("groups");
  const t = useTheme();
  const { openFeedback } = useFeedback();
  const profile = (
    <Avatar
      kind="user"
      name={me?.name}
      image={me?.customImage ?? me?.image}
      color={me?.avatarColor}
      size={HEADER_AVATAR_SIZE}
      accessibilityLabel={tProfile("title")}
      onPress={() => router.push("/profile")}
    />
  );
  return (
    <Screen>
      <Stack.Screen
        options={{
          title: "Suro",
          headerBackVisible: false,
          ...(Platform.OS === "ios"
            ? {
                headerLeft: () => profile,
                ...headerCreateAction(
                  {
                    onPress: () => router.push("/create-group"),
                    label: tGroups("createTitle"),
                  },
                  [
                    {
                      icon: MessageSquarePlus,
                      onPress: openFeedback,
                      label: tNav("feedback"),
                    },
                  ],
                ),
              }
            : {}),
          headerRight:
            Platform.OS === "ios"
              ? undefined
              : () => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      marginRight:
                        Platform.OS === "android" ? HEADER_BUTTON_INSET : 0,
                    }}
                  >
                    <Pressable
                      onPress={openFeedback}
                      accessibilityRole="button"
                      accessibilityLabel={tNav("feedback")}
                      style={({ pressed }) => ({
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        minHeight: 44,
                        paddingHorizontal: 10,
                        borderRadius: 12,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: t.border,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <MessageSquarePlus color={t.muted} size={18} />
                      <Text muted size={13}>
                        {tNav("feedback")}
                      </Text>
                    </Pressable>
                    {profile}
                    {Platform.OS !== "android" && (
                      <Pressable
                        onPress={() => router.push("/create-group")}
                        accessibilityRole="button"
                        accessibilityLabel={tGroups("createTitle")}
                        style={({ pressed }) => ({
                          minWidth: 44,
                          minHeight: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: pressed ? 0.6 : 1,
                        })}
                      >
                        <Plus color={t.primary} size={22} />
                      </Pressable>
                    )}
                  </View>
                ),
        }}
      />
      <GroupsScreenContent />
    </Screen>
  );
}
