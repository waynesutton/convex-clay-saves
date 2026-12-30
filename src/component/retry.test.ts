import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { internal } from "./_generated/api.js";
import { runMutation } from "./retry.js";

const CONFLICT =
  'Documents read from or written to the "rateLimits" table changed while this mutation was being run and on every subsequent retry.';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function call(mutation: () => Promise<unknown>) {
  const result = runMutation({ runMutation: mutation as never }, internal.players.register, { tokenHash: "hash" });
  // Handled here so that a rejection during the timers isn't reported as unhandled.
  const settled = result.then(
    (value) => ({ value }),
    (error: Error) => ({ error: error.message }),
  );
  return vi.runAllTimersAsync().then(() => settled);
}

test("a write conflict is tried again", async () => {
  const mutation = vi.fn().mockRejectedValueOnce(new Error(CONFLICT)).mockResolvedValue({ status: "ok" });
  expect(await call(mutation)).toEqual({ value: { status: "ok" } });
  expect(mutation).toHaveBeenCalledTimes(2);
});

test("it gives up in the end", async () => {
  const mutation = vi.fn().mockRejectedValue(new Error(CONFLICT));
  expect(await call(mutation)).toEqual({ error: CONFLICT });
  expect(mutation).toHaveBeenCalledTimes(5);
});

test("other errors are not tried again", async () => {
  const mutation = vi.fn().mockRejectedValue(new Error("MAX_TOTAL_MB must be a number"));
  expect(await call(mutation)).toEqual({ error: "MAX_TOTAL_MB must be a number" });
  expect(mutation).toHaveBeenCalledTimes(1);
});
