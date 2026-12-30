import { defineComponent } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";

const component = defineComponent("claySaves", {
  env: {
    // Comma-separated leaderboards that game clients may post to.
    // Add a highest believable score after a colon, such as "daily:5000,weekly".
    // Leave it unset to accept scores only from your own server code.
    CLIENT_BOARDS: v.optional(v.string()),
    // Megabytes of saves for all players together. 250 if unset.
    MAX_TOTAL_MB: v.optional(v.string()),
    // Megabytes of saves for each player. 8 if unset.
    MAX_PLAYER_MB: v.optional(v.string()),
  },
});
component.use(rateLimiter);

export default component;
