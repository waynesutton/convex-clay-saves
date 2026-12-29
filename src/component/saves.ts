import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel.js";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { INLINE_BYTES, MAX_KEYS, MAX_PLAYER_BYTES } from "./constants.js";
import { rateLimited, rateLimiter } from "./limits.js";
import { playerFromToken } from "./players.js";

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

export const load = internalQuery({
  args: { tokenHash: v.string(), key: v.string() },
  handler: async (ctx, { tokenHash, key }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const save = await findSave(ctx, playerId, key);
    return { status: "ok" as const, found: save !== null, save: toStored(save) };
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
    if ((existing?.revision ?? 0) !== args.baseRevision) {
      return { status: "conflict" as const, save: toStored(existing) };
    }

    // Rows hold at most 64 KiB of save data, so reading them all is safe.
    const rows = await ctx.db
      .query("saves")
      .withIndex("by_player_and_key", (q) => q.eq("playerId", playerId))
      .take(MAX_KEYS + 1);
    if (existing === null && rows.length >= MAX_KEYS) {
      return { status: "too_large" as const, message: "Too many save keys" };
    }
    const otherBytes = rows
      .filter((row) => row._id !== existing?._id)
      .reduce((total, row) => total + row.size, 0);
    if (otherBytes + args.size > MAX_PLAYER_BYTES) {
      return { status: "too_large" as const, message: "Player storage is full" };
    }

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
    return { status: "ok" as const, revision, updatedAt };
  },
});
