import { MINUTE } from "@convex-dev/rate-limiter";

const KIB = 1024;
export const MIB = 1024 * KIB;

/** Saves up to this size live in the row. Larger ones go to file storage. */
export const INLINE_BYTES = 64 * KIB;
/** Leaves room for JSON escaping under Clay's 8 MiB request limit. */
export const MAX_SAVE_BYTES = 3 * MIB;
/** The defaults for the MAX_PLAYER_MB and MAX_TOTAL_MB settings. The total leaves room on Convex's Free plan. */
export const DEFAULT_PLAYER_MB = 8;
export const DEFAULT_TOTAL_MB = 250;
/** More shards let more players save at once, but make a nearly full check read more rows. */
export const STORAGE_SHARDS = 32;
export const STORAGE_WARN_AT = 0.8;
/** Deleted keys count, because their rows stay behind. */
export const MAX_KEYS = 32;
export const MAX_DEVICES = 10;
export const MAX_REQUEST_CHARS = 8 * MIB;

export const LINK_CODE_LENGTH = 8;
export const LINK_CODE_TTL = 10 * MINUTE;
/** 32 characters without I, O, 0 or 1. */
export const LINK_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MAX_NAME_CHARS = 24;
export const MAX_TOP = 50;

export const RATE_LIMITS = {
  // Shared by everyone, so it is split up. On one row, most of 60 players joining at once failed.
  register: { kind: "fixed window", rate: 300, period: MINUTE, shards: 30 },
  writeSave: { kind: "token bucket", rate: 30, period: MINUTE },
  submitScore: { kind: "token bucket", rate: 10, period: MINUTE },
  createLink: { kind: "token bucket", rate: 10, period: MINUTE },
  redeemLink: { kind: "fixed window", rate: 5, period: 10 * MINUTE },
  redeemLinkGlobal: { kind: "fixed window", rate: 60, period: MINUTE },
} as const;
