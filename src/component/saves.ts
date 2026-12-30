import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel.js";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { INLINE_BYTES, MAX_KEYS } from "./constants.js";
import { limitBytes, limitGrowth, rateLimited, rateLimiter } from "./limits.js";
import { playerFromToken } from "./players.js";
import { maxPlayerBytes, reserveStorage } from "./storage.js";

/** What the HTTP layer needs to send a save back to the game. */
type StoredSave = {
  revision: number;
  deleted: boolean;
  updatedAt: number;
  json?: string;
  storageId?: Id<"_storage">;
};

function toStored(save: Doc<"saves"> | null): StoredSave {
  if (save === null) return { revision: 0, deleted: true, updatedAt: 0 };
  const { revision, deleted, updatedAt, json, storageId } = save;
  return { revision, deleted, updatedAt, json, storageId };
}

function findSave(
  ctx: QueryCtx | MutationCtx,
  playerId: Id<"players">,
  key: string,
) {
  return ctx.db
    .query("saves")
    .withIndex("by_player_and_key", (q) =>
      q.eq("playerId", playerId).eq("key", key),
    )
    .unique();
}

/** Adds up the rows once, on the first save. After that the player's own row has the totals. */
async function playerTotals(ctx: MutationCtx, player: Doc<"players">) {
  if (player.bytes !== undefined && player.keys !== undefined) {
    return { bytes: player.bytes, keys: player.keys };
  }
  // Rows hold at most 64 KiB of save data, so reading them all is safe.
  const rows = await ctx.db
    .query("saves")
    .withIndex("by_player_and_key", (q) => q.eq("playerId", player._id))
    .take(MAX_KEYS);
  return { bytes: rows.reduce((total, row) => total + row.size, 0), keys: rows.length };
}

export const list = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const rows = await ctx.db
      .query("saves")
      .withIndex("by_player_and_key", (q) => q.eq("playerId", playerId))
      .take(MAX_KEYS);
    return {
      status: "ok" as const,
      saves: rows.map(({ key, revision, size, deleted, updatedAt }) => ({
        key,
        revision,
        size,
        deleted,
        updatedAt,
      })),
    };
  },
});

/** A mutation so that downloads can be counted. It writes nothing for small or unchanged saves. */
export const load = internalMutation({
  args: {
    tokenHash: v.string(),
    key: v.string(),
    // The revision the device already has. If it's current, the save isn't sent again.
    knownRevision: v.optional(v.number()),
  },
  handler: async (ctx, { tokenHash, key, knownRevision }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const save = await findSave(ctx, playerId, key);
    const stored = toStored(save);
    const unchanged = stored.revision === knownRevision;
    const refused = await limitBytes(ctx, unchanged ? 0 : (save?.size ?? 0));
    if (refused !== null) return refused;
    return {
      status: "ok" as const,
      found: save !== null,
      unchanged,
      save: unchanged ? { ...stored, json: undefined, storageId: undefined } : stored,
    };
  },
});

export const push = internalMutation({
  args: {
    tokenHash: v.string(),
    key: v.string(),
    baseRevision: v.number(),
    json: v.string(),
    contentHash: v.string(),
    size: v.number(),
  },
  handler: async (ctx, args) => {
    const playerId = await playerFromToken(ctx, args.tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const limit = await rateLimiter.limit(ctx, "writeSave", { key: playerId });
    if (!limit.ok) return rateLimited(limit.retryAfter);

    const existing = await findSave(ctx, playerId, args.key);
    // A retry after a lost reply carries the content we already stored.
    if (
      existing !== null &&
      !existing.deleted &&
      existing.contentHash === args.contentHash
    ) {
      return {
        status: "ok" as const,
        revision: existing.revision,
        updatedAt: existing.updatedAt,
      };
    }
    const conflict = (existing?.revision ?? 0) !== args.baseRevision;
    // A conflict sends the cloud save back, so that counts as well.
    const sentBack = conflict ? (existing?.size ?? 0) : 0;
    const refused = await limitBytes(ctx, args.size + sentBack);
    if (refused !== null) return refused;
    if (conflict) {
      return { status: "conflict" as const, save: toStored(existing) };
    }

    const player = await ctx.db.get(playerId);
    if (player === null) return { status: "bad_token" as const };
    const totals = await playerTotals(ctx, player);
    if (existing === null && totals.keys >= MAX_KEYS) {
      return { status: "too_large" as const, message: "Too many save keys" };
    }
    // Saves that don't grow always fit, even after a limit has been lowered.
    const growth = args.size - (existing?.size ?? 0);
    const bytes = totals.bytes + growth;
    if (growth > 0 && bytes > maxPlayerBytes()) {
      return { status: "too_large" as const, message: "Player storage is full" };
    }
    const crowded = await limitGrowth(ctx, growth);
    if (crowded !== null) return crowded;
    if (!(await reserveStorage(ctx, bytes - (player.bytes ?? 0), bytes))) {
      return { status: "storage_full" as const };
    }
    await ctx.db.patch(playerId, {
      bytes,
      keys: totals.keys + (existing === null ? 1 : 0),
    });

    const inline = args.size <= INLINE_BYTES;
    const fields = {
      playerId,
      key: args.key,
      revision: args.baseRevision + 1,
      json: inline ? args.json : undefined,
      storageId: inline
        ? undefined
        : await ctx.storage.store(new Blob([args.json])),
      contentHash: args.contentHash,
      size: args.size,
      deleted: false,
      updatedAt: Date.now(),
    };
    if (existing === null) {
      await ctx.db.insert("saves", fields);
    } else {
      await ctx.db.replace(existing._id, fields);
      if (existing.storageId !== undefined) {
        await ctx.storage.delete(existing.storageId);
      }
    }
    return {
      status: "ok" as const,
      revision: fields.revision,
      updatedAt: fields.updatedAt,
    };
  },
});

export const remove = internalMutation({
  args: { tokenHash: v.string(), key: v.string(), baseRevision: v.number() },
  handler: async (ctx, args) => {
    const playerId = await playerFromToken(ctx, args.tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const limit = await rateLimiter.limit(ctx, "writeSave", { key: playerId });
    if (!limit.ok) return rateLimited(limit.retryAfter);

    const existing = await findSave(ctx, playerId, args.key);
    if (existing === null || existing.deleted) {
      const { revision, updatedAt } = toStored(existing);
      return { status: "ok" as const, revision, updatedAt };
    }
    if (existing.revision !== args.baseRevision) {
      const refused = await limitBytes(ctx, existing.size);
      if (refused !== null) return refused;
      return { status: "conflict" as const, save: toStored(existing) };
    }
    const revision = existing.revision + 1;
    const updatedAt = Date.now();
    await ctx.db.replace(existing._id, {
      playerId,
      key: args.key,
      revision,
      contentHash: "",
      size: 0,
      deleted: true,
      updatedAt,
    });
    if (existing.storageId !== undefined) {
      await ctx.storage.delete(existing.storageId);
    }
    const player = await ctx.db.get(playerId);
    if (player?.bytes !== undefined) {
      await ctx.db.patch(playerId, { bytes: player.bytes - existing.size });
      await reserveStorage(ctx, -existing.size);
    }
    return { status: "ok" as const, revision, updatedAt };
  },
});
