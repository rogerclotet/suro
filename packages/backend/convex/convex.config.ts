import auth from "@convex-dev/auth-v2/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(auth);

export default app;
