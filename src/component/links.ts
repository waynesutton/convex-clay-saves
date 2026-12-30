import { v } from "convex/values";
import { internalMutation } from "./_generated/server.js";
import { LINK_CODE_TTL, MAX_DEVICES } from "./constants.js";
import { limitConnection, rateLimited, rateLimiter } from "./limits.js";
import { playerFromToken } from "./players.js";

export const create = internalMutation({
  args: { tokenHash: v.string(), codeHash: v.string() },
  handler: async (ctx, { tokenHash, codeHash }) => {
    const playerId = await playerFromToken(ctx, tokenHash);
    if (playerId === null) return { status: "bad_token" as const };
    const limit = await rateLimiter.limit(ctx, "createLink", { key: playerId });
    if (!limit.ok) return rateLimited(limit.retryAfter);

    const previous = await ctx.db
      .query("linkCodes")
      .withIndex("by_player", (q) => q.eq("playerId", playerId))
      .unique();
    if (previous !== null) await ctx.db.delete(previous._id);
    const expiresAt = Date.now() + LINK_CODE_TTL;
    await ctx.db.insert("linkCodes", { playerId, codeHash, expiresAt });
    return { status: "ok" as const, expiresAt };
  },
});

export const redeem = internalMutation({
  args: {
    tokenHash: v.string(),
    codeHash: v.string(),
    newTokenHash: v.string(),
  },
  handler: async (ctx, { tokenHash, codeHash, newTokenHash }) => {
    const callerId = await playerFromToken(ctx, tokenHash);
    if (callerId === null) return { status: "bad_token" as const };
    // Results are returned, not thrown, so failed guesses still count.
    const limit = await rateLimiter.limit(ctx, "redeemLink", { key: callerId });
    if (!limit.ok) return rateLimited(limit.retryAfter);
    const refused = await limitConnection(ctx, "redeemPerConnection");
    if (refused !== null) return refused;
    const total = await rateLimiter.limit(ctx, "redeemLinkGlobal");
    if (!total.ok) return rateLimited(total.retryAfter);

    const link = await ctx.db
      .query("linkCodes")
      .withIndex("by_code_hash", (q) => q.eq("codeHash", codeHash))
      .unique();
    if (
      link === null ||
      link.expiresAt <= Date.now() ||
      link.playerId === callerId
    ) {
      return { status: "bad_code" as const };
    }
    await ctx.db.delete(link._id);

    const devices = await ctx.db
      .query("tokens")
      .withIndex("by_player", (q) => q.eq("playerId", link.playerId))
      .take(MAX_DEVICES);
    if (devices.length >= MAX_DEVICES) await ctx.db.delete(devices[0]._id);
    await ctx.db.insert("tokens", {
      playerId: link.playerId,
      tokenHash: newTokenHash,
    });
    return { status: "ok" as const };
  },
});
