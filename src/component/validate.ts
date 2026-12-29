import { MAX_NAME_CHARS } from "./constants.js";

export function isKey(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(value);
}

export function isRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Convex strings can't hold unpaired surrogates. */
export function isText(value: unknown): value is string {
  return typeof value === "string" && !/\p{Surrogate}/u.test(value);
}

/** Trims a display name. Returns null if it is empty, too long or has control characters. */
export function parseName(value: unknown): string | null {
  if (!isText(value)) return null;
  const name = value.trim();
  const length = [...name].length;
  if (length < 1 || length > MAX_NAME_CHARS) return null;
  return /\p{Cc}/u.test(name) ? null : name;
}
