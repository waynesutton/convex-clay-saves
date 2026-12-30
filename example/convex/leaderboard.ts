import { ClaySaves } from "convex-clay-saves";
import { v } from "convex/values";
import { components } from "./_generated/api.js";
import { internalMutation, query } from "./_generated/server.js";

const claySaves = new ClaySaves(components.claySaves);

/** A live leaderboard you could show on a website. Player IDs stay private. */
// sec-check: public
export const earthGuard = query({
  args: {},
  returns: v.array(v.object({ name: v.string(), score: v.number() })),
  handler: async (ctx) => {
    const rows = await claySaves.topScores(ctx, "earth-guard", 10);
    return rows.map(({ name, score }) => ({ name, score }));
  },
});

/** Moderation: run it from the Convex dashboard. */
export const removeScore = internalMutation({
  args: { playerId: v.string() },
  handler: (ctx, { playerId }) =>
    claySaves.removeScore(ctx, "earth-guard", playerId),
});
