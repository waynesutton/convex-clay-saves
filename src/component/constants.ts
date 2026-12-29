import { MINUTE } from "@convex-dev/rate-limiter";

const KIB = 1024;
const MIB = 1024 * KIB;

/** Saves up to this size live in the row. Larger ones go to file storage. */
export const INLINE_BYTES = 64 * KIB;
/** Leaves room for JSON escaping under Clay's 8 MiB request limit. */
export const MAX_SAVE_BYTES = 3 * MIB;
export const MAX_PLAYER_BYTES = 8 * MIB;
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
  register: { kind: "fixed window", rate: 300, period: MINUTE },
  writeSave: { kind: "token bucket", rate: 30, period: MINUTE },
  submitScore: { kind: "token bucket", rate: 10, period: MINUTE },
  createLink: { kind: "token bucket", rate: 10, period: MINUTE },
  redeemLink: { kind: "fixed window", rate: 5, period: 10 * MINUTE },
  redeemLinkGlobal: { kind: "fixed window", rate: 60, period: MINUTE },
} as const;
