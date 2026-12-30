import { v } from "convex/values";
import { env, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import {
  DEFAULT_PLAYER_MB,
  DEFAULT_TOTAL_MB,
  MIB,
  SMALL_PLAYER_BYTES,
  STORAGE_RESERVE_AT,
  STORAGE_SHARDS,
  STORAGE_WARN_AT,
} from "./constants.js";

/** Throws on a bad value, so a typo shows up on the first save instead of removing the limit. */
function readMegabytes(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const megabytes = Number(value);
  if (!Number.isFinite(megabytes) || megabytes <= 0) {
    throw new Error(`${name} must be a number of megabytes above 0, not "${value}"`);
  }
  return megabytes;
}

export function maxPlayerBytes(): number {
  return Math.floor(readMegabytes("MAX_PLAYER_MB", env.MAX_PLAYER_MB, DEFAULT_PLAYER_MB) * MIB);
}

/** What each shard may hold. Keeping every shard within it keeps the total within the limit. */
function shardLimit(): number {
  const megabytes = readMegabytes("MAX_TOTAL_MB", env.MAX_TOTAL_MB, DEFAULT_TOTAL_MB);
  return Math.floor((megabytes * MIB) / STORAGE_SHARDS);
}

async function readShard(ctx: QueryCtx | MutationCtx, shard: number): Promise<number> {
  const row = await ctx.db
    .query("storageTotals")
    .withIndex("by_shard", (q) => q.eq("shard", shard))
    .unique();
  return row?.bytes ?? 0;
}

async function writeShard(ctx: MutationCtx, shard: number, bytes: number): Promise<void> {
  const row = await ctx.db
    .query("storageTotals")
    .withIndex("by_shard", (q) => q.eq("shard", shard))
    .unique();
  if (row === null) await ctx.db.insert("storageTotals", { shard, bytes });
  else await ctx.db.patch(row._id, { bytes });
}

async function readShards(ctx: QueryCtx | MutationCtx): Promise<number[]> {
  return await Promise.all(
    Array.from({ length: STORAGE_SHARDS }, (_, shard) => readShard(ctx, shard)),
  );
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function warnIfFilling(used: number, limit: number): void {
  if (used < limit * STORAGE_WARN_AT) return;
  console.warn(
    `Clay saves use ${Math.round((used / limit) * 100)}% of MAX_TOTAL_MB (${Math.round(limit / MIB)} MB). ` +
      "At 100%, saves that need more space stay on the player's device.",
  );
}

/**
 * Adds to, or with a negative number takes from, the space all players share.
 * Returns false and changes nothing if there isn't room.
 *
 * One total would make every save in the game conflict with every other. So the total is split
 * into shards. Each change compares two at random, then adds to the emptier or frees from the
 * fuller, which keeps them even. A save reads more shards only when that one lacks room.
 *
 * playerBytes is what the player would hold afterwards. The last part of the space is kept for
 * players with small saves.
 */
export async function reserveStorage(
  ctx: MutationCtx,
  bytes: number,
  playerBytes = 0,
): Promise<boolean> {
  if (bytes === 0) return true;
  const share = shardLimit();
  const limit = share * STORAGE_SHARDS;
  const one = Math.floor(Math.random() * STORAGE_SHARDS);
  const two = (one + 1 + Math.floor(Math.random() * (STORAGE_SHARDS - 1))) % STORAGE_SHARDS;
  const [heldOne, heldTwo] = [await readShard(ctx, one), await readShard(ctx, two)];
  const oneIsFuller = heldOne > heldTwo;
  const start = oneIsFuller === bytes < 0 ? one : two;

  const reserveAt = share * STORAGE_RESERVE_AT;
  if (bytes > 0 && playerBytes > SMALL_PLAYER_BYTES && Math.max(heldOne, heldTwo) + bytes > reserveAt) {
    // Shards are only roughly even, so add them all up before refusing.
    const used = sum(await readShards(ctx));
    if (used + bytes > limit * STORAGE_RESERVE_AT) {
      console.warn(
        `Clay saves are nearly full: ${Math.round(used / MIB)} of ${Math.round(limit / MIB)} MB used. ` +
          "A large save was refused, because the last 10% is kept for small ones. " +
          "Raise MAX_TOTAL_MB in convex.config.ts, or use largestPlayers to find what to remove.",
      );
      return false;
    }
  }

  // Taking space back can leave a shard below 0. The total stays right.
  const changes: { shard: number; held: number; added: number }[] = [];
  let left = bytes;
  for (let i = 0; i < STORAGE_SHARDS && left !== 0; i++) {
    const shard = (start + i) % STORAGE_SHARDS;
    const held = await readShard(ctx, shard);
    const added = Math.min(left, Math.max(0, share - held));
    if (added === 0) continue;
    changes.push({ shard, held, added });
    left -= added;
  }

  if (left > 0) {
    const used = sum(await readShards(ctx));
    console.warn(
      `Clay saves are full: ${Math.round(used / MIB)} of ${Math.round(limit / MIB)} MB used. ` +
        "A save was refused. Raise MAX_TOTAL_MB in convex.config.ts, or use largestPlayers to find what to remove.",
    );
    return false;
  }
  for (const { shard, held, added } of changes) await writeShard(ctx, shard, held + added);

  const warnAt = share * STORAGE_WARN_AT;
  if (changes.some(({ held, added }) => held < warnAt && held + added >= warnAt)) {
    warnIfFilling(sum(await readShards(ctx)), limit);
  }
  return true;
}

/** For trusted app code: how much of the shared space is used. */
export const usage = query({
  args: {},
  returns: v.object({
    usedBytes: v.number(),
    limitBytes: v.number(),
    percent: v.number(),
    level: v.union(v.literal("ok"), v.literal("warning"), v.literal("full")),
  }),
  handler: async (ctx) => {
    const limitBytes = shardLimit() * STORAGE_SHARDS;
    const usedBytes = Math.max(0, sum(await readShards(ctx)));
    const used = usedBytes / limitBytes;
    return {
      usedBytes,
      limitBytes,
      percent: Math.round(used * 1000) / 10,
      level:
        used >= 1
          ? ("full" as const)
          : used >= STORAGE_WARN_AT
            ? ("warning" as const)
            : ("ok" as const),
    };
  },
});
