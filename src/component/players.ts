import { v } from "convex/values";
import type { Id } from "./_generated/dataModel.js";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { MAX_LARGEST } from "./constants.js";
import { limitConnection, rateLimited, rateLimiter } from "./limits.js";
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
    // First, so one connection can't use up everyone's share.
    const refused = await limitConnection(ctx, "registerPerConnection");
    if (refused !== null) return refused;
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

/** Signs out every device except the caller's. A waiting link code goes too, or a lost device could use it. */
export const unlinkOthers = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const limit = await rateLimiter.limit(ctx, "unlinkDevices", { key: playerId });
    if (!limit.ok) return rateLimited(limit.retryAfter);
    let unlinked = 0;
    for await (const device of ctx.db
      .query("tokens")
      .withIndex("by_player", (q) => q.eq("playerId", playerId))) {
      if (device.tokenHash === tokenHash) continue;
      await ctx.db.delete(device._id);
      unlinked++;
    }
    for await (const code of ctx.db
      .query("linkCodes")
      .withIndex("by_player", (q) => q.eq("playerId", playerId))) {
      await ctx.db.delete(code._id);
    }
    return { status: "ok" as const, unlinked };
  },
});

/** For trusted app code: who holds the most save data, largest first. */
export const largest = query({
  args: { limit: v.number() },
  returns: v.array(
    v.object({ playerId: v.id("players"), bytes: v.number(), createdAt: v.number() }),
  ),
  handler: async (ctx, { limit }) => {
    const rows = await ctx.db
      .query("players")
      .withIndex("by_bytes", (q) => q.gt("bytes", 0))
      .order("desc")
      .take(Math.max(1, Math.min(MAX_LARGEST, Math.floor(limit))));
    return rows.map((row) => ({ playerId: row._id, bytes: row.bytes ?? 0, createdAt: row._creationTime }));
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
