import { registerCore } from "@convex-dev/auth-v2/test";
import { convexTest } from "convex-test";
import schema from "../convex/schema";

const modules = import.meta.glob([
  "../convex/**/*.ts",
  "!../convex/**/*.test.ts",
]);

export function authTest() {
  const t = convexTest(schema, modules);
  registerCore(t);
  return t;
}
