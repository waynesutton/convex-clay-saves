import { defineApp } from "convex/server";
import claySaves from "convex-clay-saves/convex.config.js";

const app = defineApp();
app.use(claySaves, {
  httpPrefix: "/clay/",
  // 50,000 is far above a real score for three rounds.
  env: { CLIENT_BOARDS: "earth-guard:50000" },
});

export default app;
