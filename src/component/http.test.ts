/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api.js";
import { INLINE_BYTES, MAX_DEVICES, MAX_KEYS, MAX_SAVE_BYTES } from "./constants.js";
import schema from "./schema.js";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t, "rateLimiter");

  async function post(path: string, body: object, token?: string) {
    const response = await t.fetch(path, {
      method: "POST",
      headers: token === undefined ? {} : { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  async function player(): Promise<string> {
    return (await post("/register", {})).body.token;
  }
  const push = (token: string, json: string, baseRevision = 0, key = "save") =>
    post("/saves/push", { key, baseRevision, json }, token);
  const load = (token: string, key = "save") =>
    post("/saves/load", { key }, token);
  const files = () =>
    t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
  return { t, post, player, push, load, files };
}

beforeEach(() => {
  vi.stubEnv("CLIENT_BOARDS", "orb-run, daily");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("players", () => {
  test("only the token hash is stored", async () => {
    const { t, player } = setup();
    const token = await player();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const rows = await t.run((ctx) => ctx.db.query("tokens").collect());
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  test("missing, malformed and unknown tokens get 401 on every route", async () => {
    const { post } = setup();
    const routes: [string, object][] = [
      ["/saves/list", {}],
      ["/saves/load", { key: "save" }],
      ["/saves/push", { key: "save", baseRevision: 0, json: "{}" }],
      ["/saves/delete", { key: "save", baseRevision: 0 }],
      ["/link/create", {}],
      ["/link/redeem", { code: "ABCDEFGH" }],
      ["/scores/submit", { board: "orb-run", name: "Ada", score: 1 }],
      ["/scores/top", { board: "orb-run", limit: 10 }],
      ["/player/delete", {}],
    ];
    for (const [path, body] of routes) {
      for (const token of [undefined, "nope", "0".repeat(64)]) {
        const result = await post(path, body, token);
        expect([path, result.status, result.body.code]).toEqual([path, 401, "bad_token"]);
      }
    }
  });

  test("players cannot see or change each other's data", async () => {
    const { player, push, load, post } = setup();
    const [ada, sam] = [await player(), await player()];
    await push(ada, '{"coins":5}');
    expect((await load(sam)).body.found).toBe(false);
    expect((await post("/saves/list", {}, sam)).body.saves).toEqual([]);
    await push(sam, '{"coins":9}');
    await post("/saves/delete", { key: "save", baseRevision: 1 }, sam);
    expect((await load(ada)).body.json).toBe('{"coins":5}');
  });

  test("deleting a player removes every row and file", async () => {
    const { t, player, push, post, files } = setup();
    const token = await player();
    await push(token, "x".repeat(INLINE_BYTES + 1));
    await push(token, "{}", 0, "settings");
    await post("/link/create", {}, token);
    await post("/scores/submit", { board: "orb-run", name: "Ada", score: 3 }, token);
    expect((await post("/player/delete", {}, token)).status).toBe(200);
    const counts = await t.run(async (ctx) => ({
      players: (await ctx.db.query("players").collect()).length,
      tokens: (await ctx.db.query("tokens").collect()).length,
      saves: (await ctx.db.query("saves").collect()).length,
      linkCodes: (await ctx.db.query("linkCodes").collect()).length,
      scores: (await ctx.db.query("scores").collect()).length,
    }));
    expect(counts).toEqual({ players: 0, tokens: 0, saves: 0, linkCodes: 0, scores: 0 });
    expect(await files()).toBe(0);
  });
});

describe("saves", () => {
  test("saves around the 64 KiB cutoff load back exactly", async () => {
    const { player, push, load, files } = setup();
    const token = await player();
    const tail = '"é🎮\\n';
    const tailBytes = new TextEncoder().encode(tail).length;
    const at = "a".repeat(INLINE_BYTES - tailBytes) + tail;
    expect((await push(token, at, 0, "at")).status).toBe(200);
    expect(await files()).toBe(0);
    expect((await push(token, "a" + at, 0, "over")).status).toBe(200);
    expect(await files()).toBe(1);
    expect((await load(token, "at")).body.json).toBe(at);
    expect((await load(token, "over")).body.json).toBe("a" + at);
  });

  test("two pushes from one revision give a success and a conflict with the cloud copy", async () => {
    const { player, push, load } = setup();
    const token = await player();
    await push(token, "one");
    expect((await push(token, "two", 1)).body.revision).toBe(2);
    const late = await push(token, "other", 1);
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: "conflict", revision: 2, deleted: false, json: "two" });
    expect((await load(token)).body.json).toBe("two");
  });

  test("a conflict returns a large cloud save from file storage", async () => {
    const { player, push } = setup();
    const token = await player();
    const big = "b".repeat(INLINE_BYTES + 1);
    await push(token, big);
    expect((await push(token, "small")).body.json).toBe(big);
  });

  test("repeating a push after a lost reply does not raise the revision", async () => {
    const { player, push } = setup();
    const token = await player();
    const first = await push(token, "same");
    const again = await push(token, "same");
    expect(again).toEqual(first);
  });

  test("replacing or deleting a large save leaves no file behind", async () => {
    const { player, push, post, files } = setup();
    const token = await player();
    await push(token, "a".repeat(INLINE_BYTES + 1));
    await push(token, "b".repeat(INLINE_BYTES + 1), 1);
    expect(await files()).toBe(1);
    await push(token, "small", 2);
    expect(await files()).toBe(0);
    await push(token, "c".repeat(INLINE_BYTES + 1), 3);
    await post("/saves/delete", { key: "save", baseRevision: 4 }, token);
    expect(await files()).toBe(0);
  });

  test("a deleted save is visible as deleted, and deleting twice is safe", async () => {
    const { player, push, load, post } = setup();
    const token = await player();
    await push(token, "one");
    expect((await post("/saves/delete", { key: "save", baseRevision: 0 }, token)).status).toBe(409);
    const first = await post("/saves/delete", { key: "save", baseRevision: 1 }, token);
    expect(first.body.revision).toBe(2);
    expect(await post("/saves/delete", { key: "save", baseRevision: 1 }, token)).toEqual(first);
    const loaded = (await load(token)).body;
    expect(loaded).toMatchObject({ found: true, deleted: true, revision: 2 });
    expect("json" in loaded).toBe(false);
    expect((await push(token, "back", 2)).body.revision).toBe(3);
  });

  test("size, key count and total limits are enforced", async () => {
    const { t, player, push } = setup();
    const token = await player();
    const big = "x".repeat(MAX_SAVE_BYTES);
    expect((await push(token, big + "x", 0, "a")).status).toBe(413);
    expect((await push(token, big, 0, "a")).status).toBe(200);
    expect((await push(token, big, 0, "b")).status).toBe(200);
    expect((await push(token, big, 0, "c")).status).toBe(413);

    const other = await player();
    await t.run(async (ctx) => {
      const tokens = await ctx.db.query("tokens").collect();
      const { playerId } = tokens[1];
      for (let i = 0; i < MAX_KEYS; i++) {
        await ctx.db.insert("saves", {
          playerId, key: `k${i}`, revision: 1, json: "1", contentHash: "", size: 1, deleted: false, updatedAt: 0,
        });
      }
    });
    expect((await push(other, "1", 0, "extra")).status).toBe(413);
    expect((await push(other, "2", 1, "k0")).status).toBe(200);
  });

  test("bad input gets 400", async () => {
    const { t, player, push, post } = setup();
    const token = await player();
    expect((await push(token, "{}", 0, "../etc")).status).toBe(400);
    expect((await push(token, "{}", 0, "")).status).toBe(400);
    expect((await push(token, "{}", -1)).status).toBe(400);
    expect((await push(token, "{}", 1.5)).status).toBe(400);
    expect((await push(token, "\ud800")).status).toBe(400);
    expect((await post("/saves/push", { key: "save", baseRevision: 0 }, token)).status).toBe(400);
    for (const body of ["", "nope", "null", "[]"]) {
      expect((await t.fetch("/register", { method: "POST", body })).status).toBe(400);
    }
  });

  test("writes are rate limited per player", async () => {
    vi.useFakeTimers();
    const { player, push } = setup();
    const [ada, sam] = [await player(), await player()];
    for (let i = 0; i < 30; i++) expect((await push(ada, `${i}`, i)).status).toBe(200);
    const limited = await push(ada, "30", 30);
    expect(limited.status).toBe(429);
    expect(limited.body.retryAfterMs).toBeGreaterThan(0);
    expect((await push(sam, "1")).status).toBe(200);
  });
});

describe("storage", () => {
  const KIB = 1024;
  const text = (kib: number, letter = "s") => letter.repeat(kib * KIB);
  const totals = (t: ReturnType<typeof setup>["t"]) =>
    t.run(async (ctx) => {
      const add = (values: number[]) => values.reduce((total, value) => total + value, 0);
      return {
        counted: add((await ctx.db.query("storageTotals").collect()).map((row) => row.bytes)),
        saved: add((await ctx.db.query("saves").collect()).map((row) => row.size)),
        players: add((await ctx.db.query("players").collect()).map((row) => row.bytes ?? 0)),
      };
    });

  test("all players share one limit, and full is not reported as a rate limit", async () => {
    vi.stubEnv("MAX_TOTAL_MB", "1");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { t, player, push, load } = setup();
    const [ada, sam] = [await player(), await player()];
    expect((await push(ada, text(600))).status).toBe(200);
    expect((await t.query(api.storage.usage, {})).level).toBe("ok");
    expect((await push(sam, text(300))).status).toBe(200);
    expect(await t.query(api.storage.usage, {})).toMatchObject({ limitBytes: 1024 * KIB, percent: 87.9, level: "warning" });
    expect(warn.mock.calls.flat().join()).toContain("88% of MAX_TOTAL_MB");

    const refused = await push(sam, text(425), 1);
    expect(refused.status).toBe(507);
    expect(refused.body).toEqual({ code: "storage_full", message: expect.any(String) });
    expect(warn.mock.calls.flat().join()).toContain("Clay saves are full");
    expect((await load(sam)).body).toMatchObject({ revision: 1, json: text(300) });

    // The last byte can be used, and saves that don't grow still go through.
    expect((await push(sam, text(424), 1)).status).toBe(200);
    expect((await t.query(api.storage.usage, {})).level).toBe("full");
    expect((await push(await player(), "1")).status).toBe(507);
    expect((await push(sam, text(424, "t"), 2)).status).toBe(200);
    expect((await push(sam, text(100), 3)).status).toBe(200);
    expect((await push(await player(), text(300))).status).toBe(200);
    warn.mockRestore();
  });

  test("deleting saves and players gives the space back", async () => {
    vi.stubEnv("MAX_TOTAL_MB", "1");
    const { t, player, push, post } = setup();
    const [ada, sam] = [await player(), await player()];
    await push(ada, text(500));
    await push(sam, text(200));
    await post("/saves/delete", { key: "save", baseRevision: 1 }, ada);
    expect((await t.query(api.storage.usage, {})).usedBytes).toBe(200 * KIB);
    await post("/player/delete", {}, sam);
    expect((await t.query(api.storage.usage, {})).usedBytes).toBe(0);
  });

  test("the running totals match the saves after many changes", async () => {
    vi.useFakeTimers();
    vi.stubEnv("MAX_TOTAL_MB", "1");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { t, player, push, post } = setup();
    const tokens = await Promise.all(Array.from({ length: 6 }, player));
    const revisions = new Map<string, number>();
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      vi.advanceTimersByTime(2000);
      const token = tokens[i % tokens.length];
      const key = `k${Math.floor(i / tokens.length) % 3}`;
      const id = token + key;
      const baseRevision = revisions.get(id) ?? 0;
      const result =
        i % 11 === 10
          ? await post("/saves/delete", { key, baseRevision }, token)
          : await push(token, `${i}` + "r".repeat((i * 7919) % (150 * KIB)), baseRevision, key);
      seen.add(result.status);
      if (result.status === 200) revisions.set(id, result.body.revision);
      const { counted, saved, players } = await totals(t);
      expect(counted).toBe(saved);
      expect(players).toBe(saved);
      expect(counted).toBeLessThanOrEqual(1024 * KIB);
    }
    expect([...seen].sort()).toEqual([200, 507]); // The limit was reached along the way
    warn.mockRestore();
  });

  test("the limit for each player can be changed, and a bad setting is an error", async () => {
    vi.stubEnv("MAX_PLAYER_MB", "0.5");
    const { player, push } = setup();
    const token = await player();
    expect((await push(token, text(513))).status).toBe(413);
    expect((await push(token, text(512))).status).toBe(200);
    vi.stubEnv("MAX_PLAYER_MB", "0.1");
    expect((await push(token, text(400), 1)).status).toBe(200); // Shrinking is always allowed
    vi.stubEnv("MAX_TOTAL_MB", "lots");
    await expect(push(token, text(300), 2)).rejects.toThrow("MAX_TOTAL_MB must be a number");
  });

  test("a save the device already has is not sent again", async () => {
    const { player, push, post } = setup();
    const token = await player();
    const loadFrom = (revision: unknown) => post("/saves/load", { key: "save", revision }, token);
    for (const [revision, json] of [[1, "small"], [2, text(65)]] as const) {
      await push(token, json, revision - 1);
      expect((await loadFrom(revision - 1)).body).toMatchObject({ unchanged: false, revision, json });
      const current = (await loadFrom(revision)).body;
      expect(current).toMatchObject({ found: true, unchanged: true, revision });
      expect("json" in current).toBe(false);
    }
    expect((await loadFrom("2")).status).toBe(400);
  });
});

describe("linking", () => {
  test("a code moves a second device to the same player, once", async () => {
    const { player, push, load, post } = setup();
    const [first, second, third] = [await player(), await player(), await player()];
    await push(first, '{"coins":7}');
    const { code } = (await post("/link/create", {}, first)).body;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
    const linked = await post("/link/redeem", { code: typed }, second);
    expect(linked.status).toBe(200);
    expect((await load(linked.body.token)).body.json).toBe('{"coins":7}');
    const reused = await post("/link/redeem", { code }, third);
    const wrong = await post("/link/redeem", { code: "ZZZZZZZZ" }, third);
    expect(reused.status).toBe(404);
    expect(reused).toEqual(wrong);
  });

  test("codes expire after 10 minutes and a new code replaces the old one", async () => {
    vi.useFakeTimers();
    const { player, post } = setup();
    const [first, second] = [await player(), await player()];
    const old = (await post("/link/create", {}, first)).body.code;
    const { code } = (await post("/link/create", {}, first)).body;
    expect((await post("/link/redeem", { code: old }, second)).status).toBe(404);
    vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
    expect((await post("/link/redeem", { code }, second)).status).toBe(404);
  });

  test("guessing is limited, even though each guess fails", async () => {
    vi.useFakeTimers();
    const { player, post } = setup();
    const token = await player();
    for (let i = 0; i < 5; i++) {
      expect((await post("/link/redeem", { code: "ZZZZZZZZ" }, token)).status).toBe(404);
    }
    expect((await post("/link/redeem", { code: "ZZZZZZZZ" }, token)).status).toBe(429);
  });

  test("an extra device replaces the oldest one", async () => {
    vi.useFakeTimers();
    const { t, player, post } = setup();
    const first = await player();
    let newest = first;
    for (let i = 0; i < MAX_DEVICES; i++) {
      vi.advanceTimersByTime(60_000);
      const { code } = (await post("/link/create", {}, newest)).body;
      newest = (await post("/link/redeem", { code }, await player())).body.token;
    }
    expect((await post("/saves/list", {}, first)).status).toBe(401);
    expect((await post("/saves/list", {}, newest)).status).toBe(200);
    const total = await t.run(async (ctx) => (await ctx.db.query("tokens").collect()).length);
    expect(total).toBe(MAX_DEVICES + MAX_DEVICES);
  });
});

describe("scores", () => {
  test("keeps each player's best and marks the caller's row", async () => {
    const { player, post } = setup();
    const [ada, sam] = [await player(), await player()];
    const submit = (token: string, name: string, score: number) =>
      post("/scores/submit", { board: "orb-run", name, score }, token);
    expect((await submit(ada, " Ada ", 10)).body).toEqual({ best: 10, improved: true });
    expect((await submit(ada, "Ada", 4)).body).toEqual({ best: 10, improved: false });
    await submit(sam, "Sam", 12);
    const top = await post("/scores/top", { board: "orb-run", limit: 10 }, ada);
    expect(top.body.entries).toEqual([
      { name: "Sam", score: 12, you: false },
      { name: "Ada", score: 10, you: true },
    ]);
  });

  test("closed boards, bad names and bad limits are refused", async () => {
    const { player, post } = setup();
    const token = await player();
    const submit = (body: object) =>
      post("/scores/submit", { board: "orb-run", name: "Ada", score: 1, ...body }, token);
    expect((await submit({ board: "secret" })).status).toBe(403);
    for (const bad of [{ name: " " }, { name: "x".repeat(25) }, { name: "a\nb" }, { score: null }, { score: "9" }]) {
      expect((await submit(bad)).status).toBe(400);
    }
    vi.stubEnv("CLIENT_BOARDS", "");
    expect((await submit({})).status).toBe(403);
    expect((await post("/scores/top", { board: "orb-run", limit: 51 }, token)).status).toBe(400);
  });

  test("trusted code can post to closed boards and remove scores", async () => {
    const { t } = setup();
    const playerId = await t.run((ctx) => ctx.db.insert("players", {}));
    await t.mutation(api.scores.submit, { playerId, board: "ranked", name: "Ada", score: 5 });
    expect(await t.query(api.scores.top, { board: "ranked", limit: 5 })).toEqual([
      { playerId, name: "Ada", score: 5 },
    ]);
    expect(await t.mutation(api.scores.remove, { board: "ranked", playerId })).toBe(true);
    expect(await t.query(api.scores.top, { board: "ranked", limit: 5 })).toEqual([]);
  });
});
