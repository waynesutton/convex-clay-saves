import { defineComponent } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";

const component = defineComponent("claySaves", {
  env: {
    // Comma-separated leaderboards that game clients may post to.
    // Leave it unset to accept scores only from your own server code.
    CLIENT_BOARDS: v.optional(v.string()),
  },
});
component.use(rateLimiter);

export default component;
