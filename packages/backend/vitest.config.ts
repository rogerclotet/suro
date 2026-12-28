import { defineConfig } from "vitest/config";

// convex-test runs Convex functions in-memory; it needs the edge-runtime env
// and the convex-test package inlined.
export default defineConfig({
  test: {
    environment: "edge-runtime",
    // Convex injects these at runtime; convex-test doesn't, so file URL signing
    // (model/fileUrls.ts) would fall back to raw getUrl without them.
    env: {
      // Match convex-test's default identity issuer for v1 fixtures.
      CONVEX_SITE_URL: "https://convex.test",
      CONVEX_CLOUD_URL: "https://some-deployment.convex.cloud",
      FILE_URL_SECRET: "test-secret",
      FILE_URL_BASE: "https://files.test.suroapp.cat",
    },
    server: { deps: { inline: ["convex-test"] } },
  },
});
