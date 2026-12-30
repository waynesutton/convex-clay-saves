import { RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api.js";
import type { MutationCtx } from "./_generated/server.js";
import { FREE_BYTES, RATE_LIMITS } from "./constants.js";
import { sha256 } from "./crypto.js";

export const rateLimiter = new RateLimiter(components.rateLimiter, RATE_LIMITS);

export type RateLimited = { status: "rate_limited"; retryAfterMs: number };

export function rateLimited(retryAfter: number): RateLimited {
  return { status: "rate_limited", retryAfterMs: Math.ceil(retryAfter) };
}

/** One home or phone usually holds a whole IPv6 /64, so all of it counts as one connection. */
export function connectionOf(ip: string): string {
  const address = ip.toLowerCase().split("%")[0];
  const v4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
  if (v4 !== null) return v4[1];
  const [head, tail] = address.split("::");
  const start = head === "" ? [] : head.split(":");
  const end = tail === undefined || tail === "" ? [] : tail.split(":");
  const gap = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(gap).fill("0"), ...end];
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

/**
 * Anyone can make a new player, so limits on players alone don't stop one person.
 * These count by internet connection. Only a hash of the address is stored.
 * Returns null if the call may go ahead.
 */
export async function limitConnection(
  ctx: MutationCtx,
  name: "registerPerConnection" | "redeemPerConnection" | "bytesPerConnection" | "growthPerConnection",
  count = 1,
): Promise<RateLimited | null> {
  const { ip } = await ctx.meta.getRequestMetadata();
  if (ip === null) return null;
  const key = await sha256(connectionOf(ip));
  const limit = await rateLimiter.limit(ctx, name, { key, count });
  return limit.ok ? null : rateLimited(limit.retryAfter);
}

/** Counts save data sent or received. Small saves are free, so normal play adds no extra writes. */
export async function limitBytes(ctx: MutationCtx, bytes: number): Promise<RateLimited | null> {
  if (bytes <= FREE_BYTES) return null;
  return await limitConnection(ctx, "bytesPerConnection", bytes);
}

/** Counts new space, so filling the game's shared storage takes many connections and many days. */
export async function limitGrowth(ctx: MutationCtx, bytes: number): Promise<RateLimited | null> {
  if (bytes <= FREE_BYTES) return null;
  return await limitConnection(ctx, "growthPerConnection", bytes);
}
