import { getAuthUserId as getLegacyUserId } from "@convex-dev/auth/server";
import {
  convexAuthProvider,
  getAuthUserId as getSessionUserId,
} from "@convex-dev/auth-v2/server";
import type { QueryCtx } from "../_generated/server";

/** Convex verifies the issuer. Only v1 subjects contain a user ID. */
export async function getAuthUserId(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  if (identity.issuer === process.env.CONVEX_SITE_URL) {
    return getLegacyUserId(ctx);
  }

  // A missing or revoked v2 session must never fall back to v1 parsing.
  const provider = convexAuthProvider();
  if (!("issuer" in provider) || identity.issuer !== provider.issuer) {
    return null;
  }
  return getSessionUserId(ctx);
}

/** Current authenticated user id, or throw. Ported from requireSession. */
export async function requireUserId(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Not logged in");
  }
  return userId;
}
