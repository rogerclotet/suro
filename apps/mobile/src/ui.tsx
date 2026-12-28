import { type LucideIcon, Plus } from "lucide-react-native";
import {
  createContext,
  forwardRef,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Text as NativeText,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  View,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import { AnimatedFAB } from "react-native-paper";
import Reanimated, {
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DISPLAY_FONT, useTheme } from "./theme";

const SCREEN_HEIGHT = Dimensions.get("window").height;
const SHEET_DISMISS_DISTANCE = 96;
const SHEET_DISMISS_VELOCITY = 0.8;

// `autoFocus` runs while a native Modal is still being presented, which can
// focus a field without opening the soft keyboard. Fields inside a sheet wait
// for the Modal's native `onShow` event before requesting focus.
const SheetPresentationContext = createContext<boolean | null>(null);

// Tracks how many sheets are currently open so chrome like the FAB can step
// aside while a drawer is on screen — otherwise the FAB's bright shadow bleeds
// through the backdrop as it fades in.
const SheetCountContext = createContext<{
  anyOpen: boolean;
  acquire: () => void;
  release: () => void;
}>({ anyOpen: false, acquire: () => {}, release: () => {} });

/** Rows behind a modal sheet must stay unread. */
export function useUncoveredBySheet() {
  const { anyOpen } = useContext(SheetCountContext);
  const presented = useContext(SheetPresentationContext);
  return presented ?? !anyOpen;
}

export function SheetHost({ children }: { children: ReactNode }) {
  const [openCount, setOpenCount] = useState(0);
  const acquire = useCallback(() => setOpenCount((c) => c + 1), []);
  const release = useCallback(
    () => setOpenCount((c) => Math.max(0, c - 1)),
    [],
  );
  const value = useMemo(
    () => ({ anyOpen: openCount > 0, acquire, release }),
    [openCount, acquire, release],
  );
  return (
    <SheetCountContext.Provider value={value}>
      {children}
    </SheetCountContext.Provider>
  );
}

export function Sheet({
  visible,
  onClose,
  onClosed,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  // Fires once the sheet has fully slid out and unmounted. Use it to chain a
  // second sheet open: presenting a new Modal while this one is still mounted
  // is silently dropped on iOS, so the next sheet must wait for this.
  onClosed?: () => void;
  children: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { acquire, release } = useContext(SheetCountContext);
  const [mounted, setMounted] = useState(false);
  const [presented, setPresented] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const anim = useMemo(() => new Animated.Value(0), []);
  const dragY = useMemo(() => new Animated.Value(0), []);
  // Lifts the panel above the keyboard. RN's Modal doesn't resize its own
  // window for the keyboard on Android, so without this the keyboard covers any
  // focused TextInput inside a drawer.
  const liftAnim = useMemo(() => new Animated.Value(0), []);
  const shownRef = useRef(false);
  const dragStartRef = useRef(0);
  const onCloseRef = useRef(onClose);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onCloseRef.current = onClose;
    onClosedRef.current = onClosed;
  });

  // Register as open for as long as the parent wants us visible; release on the
  // way out so the FAB can reappear as we animate away.
  useEffect(() => {
    if (!visible) {
      return;
    }
    acquire();
    return release;
  }, [visible, acquire, release]);

  useEffect(() => {
    if (visible) {
      shownRef.current = true;
      setPresented(false);
      dragY.setValue(0);
      setMounted(true);
      Animated.timing(anim, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(anim, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setMounted(false);
          setPresented(false);
          setKeyboardHeight(0);
          dragY.setValue(0);
          if (shownRef.current) {
            shownRef.current = false;
            onClosedRef.current?.();
          }
        }
      });
    }
  }, [visible, anim, dragY]);

  const restoreAfterDrag = useCallback(() => {
    Animated.spring(dragY, {
      toValue: 0,
      speed: 24,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  }, [dragY]);

  const finishDrag = useCallback(
    (distance: number, velocity: number) => {
      if (
        distance >= SHEET_DISMISS_DISTANCE ||
        velocity >= SHEET_DISMISS_VELOCITY
      ) {
        Keyboard.dismiss();
        onCloseRef.current();
        return;
      }
      restoreAfterDrag();
    },
    [restoreAfterDrag],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          dragY.stopAnimation((value) => {
            dragStartRef.current = value;
          });
        },
        onPanResponderMove: (_event, gesture) => {
          dragY.setValue(Math.max(0, dragStartRef.current + gesture.dy));
        },
        onPanResponderRelease: (_event, gesture) => {
          finishDrag(
            Math.max(0, dragStartRef.current + gesture.dy),
            gesture.vy,
          );
        },
        onPanResponderTerminate: restoreAfterDrag,
      }),
    [dragY, finishDrag, restoreAfterDrag],
  );

  // iOS reports the keyboard before it animates in (smoother); Android only
  // fires the "did" events. Shrink the panel to fit above the keyboard and
  // lift it by the keyboard height so ScrollView children can reach every
  // field (including a trailing submit button).
  useEffect(() => {
    const showEvt =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const animateTo = (value: number, duration: number) =>
      Animated.timing(liftAnim, {
        toValue: value,
        duration: duration > 0 ? duration : 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    const onShow = Keyboard.addListener(showEvt, (e) => {
      const kb = e.endCoordinates.height;
      setKeyboardHeight(kb);
      // Lift by the full keyboard height; maxHeight below keeps the panel
      // within the safe area so the form can scroll above the keyboard.
      animateTo(kb, e.duration);
    });
    const onHide = Keyboard.addListener(hideEvt, (e) => {
      setKeyboardHeight(0);
      animateTo(0, e.duration);
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, [liftAnim]);

  if (!mounted) {
    return null;
  }

  // Backdrop fades opacity in place; only the panel translates up — so the
  // dark overlay no longer rides up with the drawer. A second translate lifts
  // the panel above the keyboard when it's open.
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [SCREEN_HEIGHT, 0],
  });
  const draggedTranslateY = Animated.add(translateY, dragY);
  const dragBackdropOpacity = dragY.interpolate({
    inputRange: [0, SCREEN_HEIGHT],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const backdropOpacity = Animated.multiply(anim, dragBackdropOpacity);
  const keyboardLift = Animated.multiply(liftAnim, -1);
  // Cap height so the sheet + keyboard fit on screen; content scrolls inside.
  // An explicit height while the keyboard is open gives ScrollView children a
  // definite bound (percentage/flex) so the create button stays reachable.
  const maxPanelHeight =
    keyboardHeight > 0
      ? SCREEN_HEIGHT - keyboardHeight - insets.top
      : SCREEN_HEIGHT * 0.92;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onShow={() => setPresented(true)}
      onRequestClose={onClose}
    >
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.4)",
          opacity: backdropOpacity,
        }}
      >
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: maxPanelHeight,
          height: keyboardHeight > 0 ? maxPanelHeight : undefined,
          backgroundColor: t.bg,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 20),
          gap: 12,
          transform: [
            { translateY: draggedTranslateY },
            { translateY: keyboardLift },
          ],
        }}
      >
        <View
          {...panResponder.panHandlers}
          style={{ height: 20, alignItems: "center", justifyContent: "center" }}
        >
          <View
            style={{
              width: 36,
              height: 5,
              borderRadius: 999,
              backgroundColor: t.muted,
              opacity: 0.45,
            }}
          />
        </View>
        <SheetPresentationContext.Provider value={presented}>
          {children}
        </SheetPresentationContext.Provider>
      </Animated.View>
    </Modal>
  );
}

// Ignore sub-threshold scroll deltas so momentum jitter and overscroll bounce
// don't make the FAB flicker between its extended and collapsed forms.
const FAB_SCROLL_THRESHOLD = 8;

/**
 * Drives the M3 extended-FAB collapse from a screen's scroll position: attach
 * `onScroll` to the screen's ScrollView/FlatList and pass `extended` to `Fab`.
 * Extended at the top; collapses to the icon-only FAB on scroll down and
 * re-extends on scroll up (the Material You behavior, per Gmail et al.).
 */
export function useFabScroll(): {
  extended: boolean;
  onScroll: ((e: NativeSyntheticEvent<NativeScrollEvent>) => void) | undefined;
} {
  const [extended, setExtended] = useState(true);
  const lastOffset = useRef(0);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = e.nativeEvent.contentOffset.y;
    const delta = offset - lastOffset.current;
    lastOffset.current = offset;
    if (offset <= 0) {
      setExtended(true);
      return;
    }
    if (Math.abs(delta) < FAB_SCROLL_THRESHOLD) {
      return;
    }
    setExtended(delta < 0);
  }, []);

  // The FAB only exists on Android (iOS creates from the header), so skip the
  // scroll subscription entirely elsewhere.
  if (Platform.OS !== "android") {
    return { extended: true, onScroll: undefined };
  }
  return { extended, onScroll };
}

// Material 3 floating action button — Android only. On iOS the create action
// lives in the navigation bar instead (a Liquid Glass "+" header item, wired
// via `sectionHeaderBadges` / `headerCreateAction`), so the FAB renders
// nothing there; a floating button isn't part of the iOS design language.
// Paper's AnimatedFAB implements the M3 extended↔collapsed morph; wire
// `extended` from `useFabScroll` so it collapses to the icon as the list
// scrolls. Colors and typeface come from our palette, not Paper's theme.
export function Fab({
  onPress,
  label,
  extended = true,
  icon: Icon = Plus,
  bottomInset = 0,
  disabled,
}: {
  onPress: () => void;
  label: string;
  extended?: boolean;
  icon?: LucideIcon;
  bottomInset?: number;
  disabled?: boolean;
}) {
  const t = useTheme();
  const { anyOpen } = useContext(SheetCountContext);
  // Hide on iOS (header "+" instead), and while any drawer is open so the FAB's
  // shadow doesn't bleed through the backdrop or ride up with the slide-in.
  if (Platform.OS !== "android" || anyOpen) {
    return null;
  }

  return (
    <AnimatedFAB
      disabled={disabled}
      accessibilityState={{ disabled }}
      icon={({ size, color }) => <Icon color={color} size={size} />}
      label={label}
      accessibilityLabel={label}
      extended={extended}
      onPress={onPress}
      color={t.onPrimary}
      animateFrom="right"
      // Paper reads the label font from its own theme; override just that slot
      // so the FAB matches the app typeface without a global PaperProvider.
      theme={{ fonts: { labelLarge: DISPLAY_FONT } }}
      style={{
        position: "absolute",
        right: 16,
        // Tab screens already clear the system navigation bar. Screens without
        // tabs pass their safe-area inset to keep the same 16dp gap.
        bottom: bottomInset + 16,
        backgroundColor: t.primary,
      }}
    />
  );
}

export function Screen({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ flex: 1, backgroundColor: t.bg }}>{children}</View>;
}

// The app is edge-to-edge (the RN 0.85 default), so the system bars are
// translucent; tell Reanimated as much or it measures the keyboard height
// against the wrong baseline on Android and under-lifts by the nav-bar inset.
//
// `useAnimatedKeyboard` reports the keyboard height from the *physical* screen
// bottom, but a lift container nested above a bottom tab bar (every list screen)
// ends well short of it. Padding by the full height there over-lifts by the
// tab-bar + nav-bar strip, leaving a dead gap between the content and the
// keyboard. Measuring the container's own distance to the window bottom and
// subtracting it makes the lift correct in both cases: ~0 for a full-screen
// container (login), the tab-bar height once nested inside the tabs.
function useKeyboardLift() {
  // Edge-to-edge makes Reanimated treat both system bars as translucent.
  const keyboard = useAnimatedKeyboard();
  const viewRef = useRef<ViewInstance>(null);
  const bottomInset = useSharedValue(0);

  const measure = useCallback(() => {
    viewRef.current?.measureInWindow((_x, y, _w, height) => {
      // How far the container's bottom edge sits above the window bottom — the
      // slice of keyboard height that never overlaps this container.
      bottomInset.value = Math.max(
        0,
        Dimensions.get("window").height - (y + height),
      );
    });
  }, [bottomInset]);

  // Re-measure when the keyboard opens: the tab bar (and thus the container's
  // bottom edge) may not be laid out yet at first `onLayout`.
  useEffect(() => {
    const evt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const sub = Keyboard.addListener(evt, measure);
    return () => sub.remove();
  }, [measure]);

  const style = useAnimatedStyle(() => ({
    paddingBottom: Math.max(0, keyboard.height.value - bottomInset.value),
  }));

  return { viewRef, onLayout: measure, style };
}

// Shrinks a scroll container when the keyboard opens so list content can scroll
// above it. Reanimated's `useAnimatedKeyboard` tracks keyboard height on the UI
// thread on both platforms — crucially including Android edge-to-edge, where the
// window no longer resizes and `automaticallyAdjustKeyboardInsets` is iOS-only.
export function KeyboardAwareView({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { viewRef, onLayout, style: liftStyle } = useKeyboardLift();
  return (
    <Reanimated.View
      ref={viewRef}
      onLayout={onLayout}
      style={[{ flex: 1 }, liftStyle, style]}
    >
      {children}
    </Reanimated.View>
  );
}

export const KeyboardAwareScrollView = forwardRef<
  ScrollViewInstance,
  ScrollViewProps
>(function KeyboardAwareScrollView(props, forwardedRef) {
  const { viewRef, onLayout, style: liftStyle } = useKeyboardLift();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const setScrollRef = useCallback(
    (node: ScrollViewInstance | null) => {
      scrollRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  // After the keyboard opens, nudge the scroll view so the focused field sits
  // above it — padding alone leaves the scroll offset unchanged.
  useEffect(() => {
    const showEvt =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const sub = Keyboard.addListener(showEvt, () => {
      const focused = TextInput.State.currentlyFocusedInput();
      if (focused && scrollRef.current) {
        requestAnimationFrame(() => {
          scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(
            focused,
            0,
            true,
          );
        });
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <Reanimated.View
      ref={viewRef}
      onLayout={onLayout}
      style={[{ flex: 1 }, liftStyle]}
    >
      <ScrollView
        ref={setScrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        {...props}
      />
    </Reanimated.View>
  );
});

// Screen for full-screen forms: lifts content above the soft keyboard and wraps
// it in a ScrollView so the action button stays reachable and taps land while
// the keyboard is up (`keyboardShouldPersistTaps`). Padding (not translate)
// shrinks the ScrollView so centered content re-centers above the keyboard and
// taller content scrolls instead of being clipped. `center` vertically centers
// the content when the keyboard is down.
export function KeyboardAwareScreen({
  children,
  center,
}: {
  children: ReactNode;
  center?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAwareScrollView
        contentContainerStyle={{
          flexGrow: 1,
          ...(center ? { justifyContent: "center" } : null),
        }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </KeyboardAwareScrollView>
    </View>
  );
}

export function Center({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      {children}
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <Center>
      <ActivityIndicator color={t.primary} size="large" />
    </Center>
  );
}

// Thin completion bar mirroring the web list preview: a muted track with a
// primary fill that's dimmed until everything is done.
export function ProgressBar({
  value,
  complete,
}: {
  value: number;
  complete?: boolean;
}) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View
      style={{
        height: 4,
        borderRadius: 999,
        backgroundColor: t.border,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          height: "100%",
          width: `${pct}%`,
          borderRadius: 999,
          backgroundColor: t.primary,
          opacity: complete ? 1 : 0.5,
        }}
      />
    </View>
  );
}

type Typography = {
  muted?: boolean;
  /** Convergence for titles, tab labels, and other prominent UI copy. */
  display?: boolean;
  size?: number;
  weight?: "400" | "700";
  strike?: boolean;
};

function useTextStyle({
  muted,
  display,
  size = 16,
  weight = "400",
  strike,
}: Typography): TextStyle {
  const t = useTheme();
  const useDisplay = display ?? (size >= 18 && weight === "700");
  return {
    fontSize: size,
    fontWeight: weight,
    ...(useDisplay ? DISPLAY_FONT : null),
    color: muted ? t.muted : t.text,
    textDecorationLine: strike ? "line-through" : "none",
  };
}

export function Text({
  muted,
  display,
  size,
  weight,
  strike,
  style,
  ...rest
}: TextProps & Typography) {
  const base = useTextStyle({ muted, display, size, weight, strike });
  return <NativeText {...rest} style={[base, style]} />;
}

/** Standalone, read-only content where a long press can select a range. */
export function SelectableText({
  children,
  style,
  ...typography
}: Typography & { children: string; style?: StyleProp<TextStyle> }) {
  const base = useTextStyle(typography);
  // iOS Text's Copy action takes the entire paragraph. A read-only UITextView
  // gives us selection handles and lets the enclosing screen own scrolling.
  if (Platform.OS === "ios") {
    return (
      <TextInput
        readOnly
        multiline
        scrollEnabled={false}
        accessibilityRole="text"
        value={children}
        style={[base, { padding: 0 }, style]}
      />
    );
  }
  return (
    <NativeText selectable style={[base, style]}>
      {children}
    </NativeText>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "ghost" | "danger";
  disabled?: boolean;
}) {
  const t = useTheme();
  const textColor =
    variant === "primary"
      ? t.onPrimary
      : variant === "danger"
        ? t.danger
        : t.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: variant === "primary" ? t.primary : "transparent",
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <NativeText
        style={{
          ...DISPLAY_FONT,
          fontSize: 16,
          textAlign: "center",
          color: textColor,
        }}
      >
        {title}
      </NativeText>
    </Pressable>
  );
}

// Equal-width row container for a sheet's secondary-action toolbar. Wrap a set
// of `IconAction`s so they share spacing and stretch to a common height.
export function IconActionBar({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 8 }}>{children}</View>;
}

// Square action button for an `IconActionBar`: an icon over a caption, so the
// glyph isn't the only cue. `label` drives accessibility; `active` fills the
// glyph (e.g. a favorite star); `destructive` tints icon, caption, and border.
export function IconAction({
  icon: Icon,
  caption,
  label,
  onPress,
  active,
  destructive,
}: {
  icon: LucideIcon;
  caption: string;
  label: string;
  onPress: () => void;
  active?: boolean;
  destructive?: boolean;
}) {
  const t = useTheme();
  const color = destructive ? t.danger : active ? t.primary : t.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        paddingVertical: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: destructive ? t.danger : t.border,
        backgroundColor: t.inputBg,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon color={color} size={20} fill={active ? color : "none"} />
      <Text size={11} numberOfLines={1} style={{ color, textAlign: "center" }}>
        {caption}
      </Text>
    </Pressable>
  );
}

export type SegmentedOption = {
  key: string;
  label: string;
  icon?: LucideIcon;
  active: boolean;
  onPress: () => void;
};

// Equal-width segmented control for mutually exclusive choices (e.g. the theme
// and language pickers in preferences).
export function Segmented({ options }: { options: SegmentedOption[] }) {
  const t = useTheme();
  return (
    <View style={[styles.segmented, { borderColor: t.border }]}>
      {options.map((option, index) => {
        const Icon = option.icon;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected: option.active }}
            onPress={option.onPress}
            style={[
              styles.segment,
              {
                backgroundColor: option.active ? t.primary : "transparent",
                borderLeftWidth: index === 0 ? 0 : 1,
                borderLeftColor: t.border,
              },
            ]}
          >
            {Icon ? (
              <Icon color={option.active ? t.onPrimary : t.text} size={16} />
            ) : null}
            <Text
              size={14}
              display
              weight={option.active ? "700" : "400"}
              style={{ color: option.active ? t.onPrimary : t.text }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Labelled form block: bold label above the control, optional italic hint below.
export function Section({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text size={16} display weight="700">
        {label}
      </Text>
      {children}
      {hint ? (
        <Text muted size={13} style={{ fontStyle: "italic" }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

// Standard edge inset for header-bar actions. A custom headerLeft/headerRight
// doesn't inherit the native header's inset, so each one applies it itself.
export const HEADER_BUTTON_INSET = 16;

// RN's TextInputProps predates React 19's ref-as-prop, so accept it explicitly
// for hosts that need to refocus the input imperatively.
export function Field({
  style,
  autoFocus,
  ref: forwardedRef,
  ...props
}: TextInputProps & { ref?: Ref<TextInputInstance> }) {
  const t = useTheme();
  const sheetPresented = useContext(SheetPresentationContext);
  const inputRef = useRef<TextInputInstance>(null);
  const setInputRef = useCallback(
    (node: TextInputInstance | null) => {
      inputRef.current = node;
      if (typeof forwardedRef === "function") {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  useEffect(() => {
    if (!autoFocus || sheetPresented !== true) {
      return;
    }
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, sheetPresented]);

  return (
    <TextInput
      ref={setInputRef}
      placeholderTextColor={t.muted}
      autoFocus={sheetPresented === null ? autoFocus : false}
      {...props}
      style={[
        styles.field,
        {
          backgroundColor: t.inputBg,
          borderColor: t.border,
          color: t.text,
        },
        style,
      ]}
    />
  );
}

export function Card({
  children,
  onPress,
  muted = false,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  // Recede the card into a tonal surface (e.g. settled expense pots).
  muted?: boolean;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const inner = (
    <View
      style={[
        styles.card,
        { backgroundColor: muted ? t.navBar : t.card, borderColor: t.border },
      ]}
    >
      {children}
    </View>
  );
  if (!onPress) {
    return inner;
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  field: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
  },
  card: { borderWidth: 1, borderRadius: 14, padding: 16 },
  segmented: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
  },
});
