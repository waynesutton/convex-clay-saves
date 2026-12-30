import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  players: defineTable({
    // Running totals of the player's saves. Unset until the first save.
    bytes: v.optional(v.number()),
    keys: v.optional(v.number()),
  }).index("by_bytes", ["bytes"]),

  // Bytes of saves held for all players, split into shards. A shard can go below zero.
  storageTotals: defineTable({
    shard: v.number(),
    bytes: v.number(),
  }).index("by_shard", ["shard"]),

  // One row per linked device. Only the hash of a token is ever stored.
  tokens: defineTable({
    playerId: v.id("players"),
    tokenHash: v.string(),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_player", ["playerId"]),

  saves: defineTable({
    playerId: v.id("players"),
    key: v.string(),
    revision: v.number(),
    // Small saves use json, large ones use storageId, deleted ones neither.
    json: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    contentHash: v.string(),
    size: v.number(),
    // Deleted saves keep their row so other devices learn about it.
    deleted: v.boolean(),
    updatedAt: v.number(),
  }).index("by_player_and_key", ["playerId", "key"]),

  linkCodes: defineTable({
    playerId: v.id("players"),
    codeHash: v.string(),
    expiresAt: v.number(),
  })
    .index("by_code_hash", ["codeHash"])
    .index("by_player", ["playerId"]),

  // Each player's best score on each board.
  scores: defineTable({
    board: v.string(),
    playerId: v.id("players"),
    name: v.string(),
    score: v.number(),
  })
    .index("by_board_and_score", ["board", "score"])
    .index("by_board_and_player", ["board", "playerId"])
    .index("by_player", ["playerId"]),
});
