import { v } from "convex/values";
import type { Id } from "./_generated/dataModel.js";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { MAX_TOP } from "./constants.js";
import { rateLimited, rateLimiter } from "./limits.js";
import { playerFromToken } from "./players.js";
import { isKey, isScore, parseName } from "./validate.js";

async function saveBest(
  ctx: MutationCtx,
  entry: { board: string; playerId: Id<"players">; name: string; score: number },
) {
  const existing = await ctx.db
    .query("scores")
    .withIndex("by_board_and_player", (q) =>
      q.eq("board", entry.board).eq("playerId", entry.playerId),
    )
    .unique();
  if (existing === null) {
    await ctx.db.insert("scores", entry);
    return { best: entry.score, improved: true };
  }
  const improved = entry.score > existing.score;
  const best = improved ? entry.score : existing.score;
  await ctx.db.patch(existing._id, { name: entry.name, score: best });
  return { best, improved };
}

function topRows(ctx: QueryCtx, board: string, limit: number) {
  return ctx.db
    .query("scores")
    .withIndex("by_board_and_score", (q) => q.eq("board", board))
    .order("desc")
    .take(Math.max(1, Math.min(MAX_TOP, Math.floor(limit))));
}

export const submitByToken = internalMutation({
  args: {
    tokenHash: v.string(),
    board: v.string(),
    name: v.string(),
    score: v.number(),
  },
  handler: async (ctx, { tokenHash, ...entry }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const limit = await rateLimiter.limit(ctx, "submitScore", {
      key: playerId,
    });
    if (!limit.ok) return rateLimited(limit.retryAfter);
    const result = await saveBest(ctx, { ...entry, playerId });
    return { status: "ok" as const, ...result };
  },
});

export const topByToken = internalQuery({
  args: { tokenHash: v.string(), board: v.string(), limit: v.number() },
  handler: async (ctx, { tokenHash, board, limit }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const rows = await topRows(ctx, board, limit);
    return {
      status: "ok" as const,
      entries: rows.map((row) => ({
        name: row.name,
        score: row.score,
        you: row.playerId === playerId,
      })),
    };
  },
});

/** For trusted app code. Posts to any board, ignoring CLIENT_BOARDS. */
export const submit = mutation({
  args: {
    playerId: v.id("players"),
    board: v.string(),
    name: v.string(),
    score: v.number(),
  },
  returns: v.object({ best: v.number(), improved: v.boolean() }),
  handler: async (ctx, args) => {
    const name = parseName(args.name);
    if (!isKey(args.board)) throw new Error("Invalid board");
    if (name === null) throw new Error("Invalid name");
    if (!isScore(args.score)) throw new Error("Invalid score");
    if ((await ctx.db.get(args.playerId)) === null) {
      throw new Error("Unknown player");
    }
    return await saveBest(ctx, { ...args, name });
  },
});

/** For trusted app code, such as a live leaderboard on a website. */
export const top = query({
  args: { board: v.string(), limit: v.number() },
  returns: v.array(
    v.object({ playerId: v.id("players"), name: v.string(), score: v.number() }),
  ),
  handler: async (ctx, { board, limit }) => {
    const rows = await topRows(ctx, board, limit);
    return rows.map(({ playerId, name, score }) => ({ playerId, name, score }));
  },
});

/** For trusted app code: moderation. */
export const remove = mutation({
  args: { board: v.string(), playerId: v.id("players") },
  returns: v.boolean(),
  handler: async (ctx, { board, playerId }) => {
    const row = await ctx.db
      .query("scores")
      .withIndex("by_board_and_player", (q) =>
        q.eq("board", board).eq("playerId", playerId),
      )
      .unique();
    if (row === null) return false;
    await ctx.db.delete(row._id);
    return true;
  },
});
