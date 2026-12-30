import { MAX_NAME_CHARS } from "./constants.js";

export function isKey(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(value);
}

export function isRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isScore(value: unknown): value is number {
  return typeof value === "number" && Math.abs(value) <= Number.MAX_SAFE_INTEGER;
}

/** Convex strings can't hold unpaired surrogates. */
export function isText(value: unknown): value is string {
  return typeof value === "string" && !/\p{Surrogate}/u.test(value);
}

/** Characters that can't be seen, or that reverse the text around them. */
const HIDDEN = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** Trims a display name. Returns null if it is empty, too long, or could pass for someone else's. */
export function parseName(value: unknown): string | null {
  if (!isText(value)) return null;
  const name = value.trim();
  const length = [...name].length;
  if (length < 1 || length > MAX_NAME_CHARS) return null;
  return HIDDEN.test(name) || !VISIBLE.test(name) ? null : name;
}
