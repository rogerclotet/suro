import { decodeJwt, exportPKCS8, generateKeyPair } from "jose";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { authTest } from "../test/auth";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const email = "review@example.test";
const code = "424242";

beforeAll(async () => {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  vi.stubEnv("JWT_PRIVATE_KEY", await exportPKCS8(privateKey));
  vi.stubEnv("SITE_URL", "https://example.test");
  vi.stubEnv("AUTH_REVIEW_EMAIL", email);
  vi.stubEnv("AUTH_REVIEW_OTP", code);
});

afterAll(() => vi.unstubAllEnvs());

function identity(token: string) {
  const { iss, sub } = decodeJwt(token);
  if (!iss || !sub) throw new Error("Missing token identity");
  return { issuer: iss, subject: sub };
}

// Stand in for a verified v2 provider only inside the test backend.
function issueSession(t: ReturnType<typeof authTest>, userId: Id<"users">) {
  return t.mutation(components.auth.public._internal_dangerous_signIn, {
    userId,
    claims: { method: "test", profile: {} },
    componentPath: "test",
    accessTokenTtlSeconds: 60,
    refreshInactivityTimeoutSeconds: 3600,
    sessionMaxLifetimeSeconds: 3600,
  });
}

it("keeps mobile OTP and refresh working alongside v2 for the same project", async () => {
  const t = authTest();
  const provider = "resend-otp";
  await t.action(api.auth.signIn, { provider, params: { email } });
  const { tokens } = await t.action(api.auth.signIn, {
    provider,
    params: { email, code },
  });
  if (!tokens) throw new Error("Expected a mobile session");
  const mobile = t.withIdentity(identity(tokens.token));
  const user = await mobile.query(api.users.me);
  if (!user) throw new Error("Expected a signed-in user");
  const projects = await mobile.query(api.projects.listMine);
  expect(projects).toHaveLength(1);

  const session = await issueSession(t, user._id);
  const v2 = t.withIdentity(identity(session.accessToken));
  expect(await v2.query(api.users.me)).toEqual(user);
  expect(await v2.query(api.projects.listMine)).toEqual(projects);
  const refresh = await t.mutation(api.authV2.refreshSession, {
    refreshToken: session.refreshToken,
  });
  if (refresh.kind !== "rotated") throw new Error("Expected v2 refresh");
  await t.mutation(api.authV2.signOut, {
    refreshToken: refresh.tokens.refreshToken,
  });
  expect(await v2.query(api.users.me)).toBeNull();
  await expect(v2.query(api.projects.listMine)).rejects.toThrow(
    "Not logged in",
  );

  const renewed = await t.action(api.auth.signIn, {
    refreshToken: tokens.refreshToken,
  });
  if (!renewed.tokens) throw new Error("Expected mobile refresh");
  const resumed = t.withIdentity(identity(renewed.tokens.token));
  expect(await resumed.query(api.projects.listMine)).toEqual(projects);
  await resumed.action(api.auth.signOut, {});
  expect(
    await t.run((ctx) => ctx.db.query("authSessions").collect()),
  ).toHaveLength(0);
});

it("revokes v2 sessions when an older app deletes the account", async () => {
  const t = authTest();
  const userId = await t.run((ctx) => ctx.db.insert("users", { email }));
  const session = await issueSession(t, userId);
  const mobile = t.withIdentity({ subject: `${userId}|session` });
  await mobile.mutation(api.users.deleteAccount, {});
  expect(
    await t.mutation(api.authV2.refreshSession, {
      refreshToken: session.refreshToken,
    }),
  ).toEqual({ kind: "noSession" });
});

it("never interprets a v2 subject as a legacy user ID", async () => {
  const t = authTest();
  const userId = await t.run((ctx) => ctx.db.insert("users", { email }));
  const session = await issueSession(t, userId);
  const { issuer } = identity(session.accessToken);
  const client = t.withIdentity({ issuer, subject: `${userId}|session` });
  expect(await client.query(api.users.me)).toBeNull();
});
