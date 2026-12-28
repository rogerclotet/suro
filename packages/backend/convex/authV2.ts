import { setupConvexAuth } from "@convex-dev/auth-v2/server";
import { components } from "./_generated/api";

// Keep v2's mutation-based session protocol separate from the auth:signIn
// and auth:signOut actions used by installed clients.
export const { refreshSession, signOut, isAuthenticated } = setupConvexAuth({
  component: components.auth,
});
