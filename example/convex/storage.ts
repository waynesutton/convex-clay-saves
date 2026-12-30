import { ClaySaves } from "convex-clay-saves";
import { v } from "convex/values";
import { components } from "./_generated/api.js";
import { internalMutation, internalQuery } from "./_generated/server.js";

const claySaves = new ClaySaves(components.claySaves);

/** How full the saves are: run `npx convex run storage:usage`. */
export const usage = internalQuery({
  args: {},
  handler: (ctx) => claySaves.storageUsage(ctx),
});

/** Who holds the most: run `npx convex run storage:largest`. */
export const largest = internalQuery({
  args: {},
  handler: (ctx) => claySaves.largestPlayers(ctx, 20),
});

/** Deletes one player and everything they saved. This can't be undone. */
export const deletePlayer = internalMutation({
  args: { playerId: v.string() },
  handler: (ctx, { playerId }) => claySaves.deletePlayer(ctx, playerId),
});
