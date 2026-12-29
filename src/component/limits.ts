import { RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api.js";
import { RATE_LIMITS } from "./constants.js";

export const rateLimiter = new RateLimiter(components.rateLimiter, RATE_LIMITS);

export type RateLimited = { status: "rate_limited"; retryAfterMs: number };

export function rateLimited(retryAfter: number): RateLimited {
  return { status: "rate_limited", retryAfterMs: Math.ceil(retryAfter) };
}
