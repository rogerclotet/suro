import { convexAuthProvider } from "@convex-dev/auth-v2/server";

export default {
  providers: [
    {
      // Existing mobile and web clients use the v1 site issuer.
      domain: process.env.CONVEX_SITE_URL,
      applicationID: "convex",
    },
    convexAuthProvider(),
  ],
};
