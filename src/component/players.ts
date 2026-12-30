import { v } from "convex/values";
import type { Id } from "./_generated/dataModel.js";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { rateLimited, rateLimiter } from "./limits.js";
import { reserveStorage } from "./storage.js";

export async function playerFromToken(
  ctx: QueryCtx | MutationCtx,
  tokenHash: string,
): Promise<Id<"players"> | null> {
  const token = await ctx.db
    .query("tokens")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
  return token?.playerId ?? null;
}

export const register = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const limit = await rateLimiter.limit(ctx, "register");
    if (!limit.ok) return rateLimited(limit.retryAfter);
    const playerId = await ctx.db.insert("players", {});
    await ctx.db.insert("tokens", { playerId, tokenHash });
    return { status: "ok" as const };
  },
});

async function removePlayer(ctx: MutationCtx, playerId: Id<"players">) {
  const player = await ctx.db.get(playerId);
  await reserveStorage(ctx, -(player?.bytes ?? 0));
  for await (const save of ctx.db
    .query("saves")
    .withIndex("by_player_and_key", (q) => q.eq("playerId", playerId))) {
    if (save.storageId !== undefined) await ctx.storage.delete(save.storageId);
    await ctx.db.delete(save._id);
  }
  for (const table of ["tokens", "linkCodes", "scores"] as const) {
    for await (const row of ctx.db
      .query(table)
      .withIndex("by_player", (q) => q.eq("playerId", playerId))) {
      await ctx.db.delete(row._id);
    }
  }
  await ctx.db.delete(playerId);
}

export const removeByToken = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    await removePlayer(ctx, playerId);
    return { status: "ok" as const };
  },
});

/** For trusted app code. Use `ClaySaves.getPlayerId`, which hashes for you. */
export const getByTokenHash = query({
  args: { tokenHash: v.string() },
  returns: v.union(v.id("players"), v.null()),
  handler: (ctx, { tokenHash }) => playerFromToken(ctx, tokenHash),
});

/** For trusted app code: support and privacy requests. */
export const remove = mutation({
  args: { playerId: v.id("players") },
  returns: v.boolean(),
  handler: async (ctx, { playerId }) => {
    if ((await ctx.db.get(playerId)) === null) return false;
    await removePlayer(ctx, playerId);
    return true;
  },
});
