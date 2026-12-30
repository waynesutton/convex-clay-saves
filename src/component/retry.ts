import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from "convex/server";
import type { ActionCtx } from "./_generated/server.js";

const RETRIES = 4;
const FIRST_WAIT_MS = 100;

/** The text of https://docs.convex.dev/error#1. Convex gives it no code to check instead. */
function isWriteConflict(error: unknown): boolean {
  return error instanceof Error && error.message.includes("changed while this mutation was being run");
}

/**
 * Convex retries a mutation a few times when others change the same rows, then gives up. HTTP
 * actions aren't retried at all, so without this a busy moment reaches the player as an error.
 * It's safe to run again, because a mutation that failed this way saved nothing.
 */
export async function runMutation<M extends FunctionReference<"mutation", "internal">>(
  ctx: Pick<ActionCtx, "runMutation">,
  mutation: M,
  ...args: OptionalRestArgs<M>
): Promise<FunctionReturnType<M>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await ctx.runMutation(mutation, ...args);
    } catch (error) {
      if (attempt === RETRIES || !isWriteConflict(error)) throw error;
      // A random wait, so calls that collided don't collide again.
      const wait = FIRST_WAIT_MS * 2 ** attempt * (0.5 + Math.random());
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
