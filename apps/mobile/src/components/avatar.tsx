import {
  Image,
  Pressable,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { catppuccinSwatch } from "@/lib/catppuccin-colors";
import { initials } from "@/lib/initials";
import { useTheme } from "@/theme";
import { Text } from "@/ui";

/** Size for the group/profile badges in the navigation header. */
export const HEADER_AVATAR_SIZE = 34;

export { initials } from "@/lib/initials";

/**
 * Circular user avatars and rounded-square group avatars: the picture if set,
 * otherwise initials on the entity's Catppuccin color. When `onPress` is given
 * the avatar itself is the button — there's no wrapping container.
 */
export function Avatar({
  kind,
  name,
  image,
  color,
  size = 30,
  onPress,
  accessibilityLabel,
  style,
}: {
  kind: "user" | "group";
  name?: string | null;
  image?: string | null;
  color?: string | null;
  size?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const swatch = catppuccinSwatch(color);
  const base: ViewStyle = {
    width: size,
    height: size,
    borderRadius: kind === "user" ? size / 2 : Math.round(size * 0.3),
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: image ? t.inputBg : (swatch?.bg ?? t.primary),
  };

  const content = image ? (
    <Image source={{ uri: image }} style={{ width: size, height: size }} />
  ) : (
    <Text
      weight="700"
      size={Math.round(size * 0.42)}
      style={{ color: swatch?.fg ?? t.onPrimary }}
    >
      {name ? initials(name) : ""}
    </Text>
  );

  if (!onPress) {
    return <View style={[base, style]}>{content}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, { opacity: pressed ? 0.8 : 1 }, style]}
    >
      {content}
    </Pressable>
  );
}
