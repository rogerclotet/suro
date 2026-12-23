import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "backend/convex/_generated/api";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import * as AppleAuthentication from "expo-apple-authentication";
import { makeRedirectUri } from "expo-auth-session";
import * as Linking from "expo-linking";
import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode, useEffect, useState } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useLocale, useTranslations } from "@/i18n";
import { pendingInvitation } from "@/lib/pending-invitation";
import { useTheme } from "@/theme";
import { Button, Field, KeyboardAwareScreen, Text } from "@/ui";

// Finishes any auth session that was pending when the app was backgrounded.
WebBrowser.maybeCompleteAuthSession();

const redirectTo = makeRedirectUri();

// Reuses the splash icon so the splash → login handoff keeps the same mark.
const logo = require("@/assets/images/splash-icon.png");

type OAuthProvider = "google" | "apple";

// The official multicolor "G" from Google's sign-in branding guidelines —
// users recognize the standard mark faster than a text-only button.
function GoogleLogo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18">
      <Path
        fill="#4285F4"
        d="M17.64 9.2045c0-.6382-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.874 2.6836-6.615z"
      />
      <Path
        fill="#34A853"
        d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.859-3.0477.859-2.344 0-4.3282-1.5831-5.0359-3.7104H.9574v2.3318C2.4382 15.9832 5.4818 18 9 18z"
      />
      <Path
        fill="#FBBC05"
        d="M3.9641 10.71c-.18-.54-.2823-1.1168-.2823-1.71s.1023-1.17.2823-1.71V4.9582H.9574A8.9965 8.9965 0 0 0 0 9c0 1.4523.3477 2.8268.9574 4.0418L3.9641 10.71z"
      />
      <Path
        fill="#EA4335"
        d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.4259 0 9 0 5.4818 0 2.4382 2.0168.9574 4.9582L3.9641 7.29C4.6718 5.1627 6.6559 3.5795 9 3.5795z"
      />
    </Svg>
  );
}

function AppleLogo({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={color}
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.03 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-.702"
      />
    </Svg>
  );
}

// Standard provider sign-in button: a hairline-bordered surface with the
// provider's mark beside a centered label — mirroring the web login's CTAs.
function OAuthButton({
  title,
  logo,
  background,
  borderColor,
  labelColor,
  onPress,
  disabled,
}: {
  title: string;
  logo: ReactNode;
  background: string;
  borderColor: string;
  labelColor: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor,
        backgroundColor: background,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {logo}
      <Text weight="700" style={{ color: labelColor }}>
        {title}
      </Text>
    </Pressable>
  );
}

function Divider({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
      <Text muted size={13}>
        {label}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
    </View>
  );
}

export default function Login() {
  const { signIn } = useAuthActions();
  const { isAuthenticated } = useConvexAuth();
  // Auth-free config query: it must fire while signed out — it feeds the
  // login screen — so it is deliberately not gated with "skip".
  const oauthProviders = useQuery(api.auth.oauthProviders);
  const t = useTranslations("mobile.auth");
  const locale = useLocale();
  const stageOtpLocale = useMutation(api.authOtpLocale.stage);
  const theme = useTheme();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // iOS uses the native Sign in with Apple sheet: the web redirect flow can't
  // complete inside the app because Safari/WebKit drops the OAuth state cookie
  // on Apple's cross-site `form_post`. Native availability is async, so gate the
  // button on it (false on Android/web, where we keep the web OAuth flow).
  const [appleNativeReady, setAppleNativeReady] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") {
      return;
    }
    AppleAuthentication.isAvailableAsync().then(setAppleNativeReady);
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("genericError"));
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () =>
    run(async () => {
      await stageOtpLocale({ email, locale });
      await signIn("resend-otp", { email });
      setStep("code");
    });

  const verifyCode = (value: string = code) =>
    run(async () => {
      await signIn("resend-otp", { email, code: value });
    });

  const signInWithOAuth = (provider: OAuthProvider) =>
    run(async () => {
      const { redirect } = await signIn(provider, { redirectTo });
      if (!redirect) {
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(
        redirect.toString(),
        redirectTo,
      );
      if (result.type !== "success") {
        return;
      }
      const returnedCode = Linking.parse(result.url).queryParams?.code;
      if (typeof returnedCode === "string") {
        await signIn(provider, { code: returnedCode });
      }
    });

  // Native iOS flow: the system sheet returns an identity token (a JWT Apple
  // signs) which the `apple-native` backend provider verifies — no browser.
  const signInWithAppleNative = () =>
    run(async () => {
      let credential: AppleAuthentication.AppleAuthenticationCredential;
      try {
        credential = await AppleAuthentication.signInAsync({
          requestedScopes: [
            AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
            AppleAuthentication.AppleAuthenticationScope.EMAIL,
          ],
        });
      } catch (err) {
        // Tapping Cancel on the native sheet throws — treat it as a no-op.
        if (
          err !== null &&
          typeof err === "object" &&
          "code" in err &&
          err.code === "ERR_REQUEST_CANCELED"
        ) {
          return;
        }
        throw err;
      }
      if (credential.identityToken === null) {
        throw new Error(t("genericError"));
      }
      // Apple sends the name only on the first authorization; forward it when
      // present so the backend can store it before falling back to the email.
      const name = [
        credential.fullName?.givenName,
        credential.fullName?.familyName,
      ]
        .filter(Boolean)
        .join(" ");
      await signIn("apple-native", {
        identityToken: credential.identityToken,
        name,
      });
    });

  // iOS shows the Apple button when the native sheet is available; other
  // platforms show it only when the web Apple OAuth provider is configured.
  const showAppleButton =
    Platform.OS === "ios" ? appleNativeReady : Boolean(oauthProviders?.apple);
  const onApplePress =
    Platform.OS === "ios"
      ? signInWithAppleNative
      : () => signInWithOAuth("apple");

  // Once Convex Auth flips to authenticated (OAuth or OTP), leave the login
  // screen automatically — otherwise it sits here until a manual reload.
  if (isAuthenticated) {
    // Resume the invitation that sent the user here, if any. Otherwise hand off
    // to the index router, which resumes the last group (or routes to group
    // creation when the user has none).
    return <Redirect href={pendingInvitation() ?? "/"} />;
  }

  return (
    <KeyboardAwareScreen center>
      <View style={{ gap: 16, padding: 24 }}>
        <Image
          source={logo}
          resizeMode="contain"
          accessibilityRole="image"
          accessibilityLabel="Suro"
          style={{ width: 88, height: 88, alignSelf: "center" }}
        />
        <Text size={40} weight="700" style={{ textAlign: "center" }}>
          Suro
        </Text>
        <Text muted style={{ textAlign: "center" }}>
          {t("tagline")}
        </Text>

        {step === "email" ? (
          <>
            {/* Primary CTAs, matching the web login's hierarchy: OAuth first,
                email code as the secondary path below the divider. */}
            <OAuthButton
              title={t("continueWithGoogle")}
              logo={<GoogleLogo size={20} />}
              background={theme.card}
              borderColor={theme.border}
              labelColor={theme.text}
              disabled={busy}
              onPress={() => signInWithOAuth("google")}
            />
            {showAppleButton ? (
              // Apple's HIG: black button on light surfaces, white on dark —
              // `text` over `bg` gives exactly that in both schemes. iOS runs
              // the native sheet; Android falls back to the web OAuth flow.
              <OAuthButton
                title={t("continueWithApple")}
                logo={<AppleLogo size={20} color={theme.bg} />}
                background={theme.text}
                borderColor={theme.text}
                labelColor={theme.bg}
                disabled={busy}
                onPress={onApplePress}
              />
            ) : null}
            <Divider label={t("or")} />
            <Field
              placeholder={t("emailPlaceholder")}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              inputMode="email"
              editable={!busy}
            />
            <Button
              title={busy ? t("sending") : t("sendCode")}
              variant="ghost"
              disabled={busy || email.length === 0}
              onPress={sendCode}
            />
          </>
        ) : (
          <>
            <Text muted style={{ textAlign: "center" }}>
              {t("codeSentTo", { email })}
            </Text>
            <Field
              placeholder={t("codePlaceholder")}
              value={code}
              onChangeText={(text) => {
                setCode(text);
                // number-pad has no return key, so auto-submit once the full
                // 6-digit code is entered — the user never has to find a button.
                if (text.length === 6 && !busy) {
                  verifyCode(text);
                }
              }}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={6}
              editable={!busy}
              autoFocus
            />
            <Button
              title={busy ? t("verifying") : t("verifyCode")}
              disabled={busy || code.length === 0}
              onPress={() => verifyCode()}
            />
            <Button
              title={t("differentEmail")}
              variant="ghost"
              onPress={() => {
                setStep("email");
                setCode("");
                setError(null);
              }}
            />
          </>
        )}

        {error ? (
          <Text size={13} style={{ textAlign: "center", color: theme.danger }}>
            {error}
          </Text>
        ) : null}
      </View>
    </KeyboardAwareScreen>
  );
}
