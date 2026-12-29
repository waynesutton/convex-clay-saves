import { ClaySaves } from "convex-clay-saves";
import { v } from "convex/values";
import { components } from "./_generated/api.js";
import { internalMutation, query } from "./_generated/server.js";

const claySaves = new ClaySaves(components.claySaves);

/** A live leaderboard you could show on a website. Player IDs stay private. */
export const orbRun = query({
  args: {},
  handler: async (ctx) => {
    const rows = await claySaves.topScores(ctx, "orb-run", 10);
    return rows.map(({ name, score }) => ({ name, score }));
  },
});

/** Moderation: run it from the Convex dashboard. */
export const removeScore = internalMutation({
  args: { playerId: v.string() },
  handler: (ctx, { playerId }) =>
    claySaves.removeScore(ctx, "orb-run", playerId),
});
