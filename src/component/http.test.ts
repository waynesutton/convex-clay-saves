/// <reference types="vite/client" />
import { RateLimiter } from "@convex-dev/rate-limiter";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api.js";
import { INLINE_BYTES, MAX_DEVICES, MAX_KEYS, MAX_SAVE_BYTES } from "./constants.js";
import { connectionOf } from "./limits.js";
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
  vi.stubEnv("CLIENT_BOARDS", "earth-guard, daily");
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
      ["/devices/unlink-others", {}],
      ["/scores/submit", { board: "earth-guard", name: "Ada", score: 1 }],
      ["/scores/top", { board: "earth-guard", limit: 10 }],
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
    await post("/scores/submit", { board: "earth-guard", name: "Ada", score: 3 }, token);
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
    expect(warn.mock.calls.flat().join()).toContain("Clay saves are nearly full");
    expect((await load(sam)).body).toMatchObject({ revision: 1, json: text(300) });

    // The last 10% is for players with small saves, down to the last byte.
    expect((await push(sam, text(330), 1)).status).toBe(507);
    expect((await push(await player(), text(124))).status).toBe(200);
    expect((await t.query(api.storage.usage, {})).level).toBe("full");
    expect((await push(await player(), "1")).status).toBe(507);
    expect(warn.mock.calls.flat().join()).toContain("Clay saves are full");
    // Saves that don't grow still go through, and freed space can be used.
    expect((await push(sam, text(300, "t"), 1)).status).toBe(200);
    expect((await push(sam, text(100), 2)).status).toBe(200);
    expect((await push(await player(), text(200))).status).toBe(200);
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

describe("one connection can't use up the game", () => {
  function from(t: ReturnType<typeof setup>["t"], ip: string | null) {
    const caller = t.withRequestMetadata({ ip });
    const post = async (path: string, body: object, token?: string) => {
      const response = await caller.fetch(path, {
        method: "POST",
        headers: token === undefined ? {} : { Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    return { post, player: async () => (await post("/register", {})).body.token as string };
  }

  test("new players are limited for each connection, not only in total", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const busy = from(t, "203.0.113.7");
    // The limit is split into shards, so the first refusal comes near 60, never after it.
    let joined = 0;
    let refused = await busy.post("/register", {});
    for (; refused.status === 200; joined++) refused = await busy.post("/register", {});
    expect(joined).toBeGreaterThan(40);
    expect(joined).toBeLessThanOrEqual(60);
    expect(refused.status).toBe(429);
    expect(refused.body.retryAfterMs).toBeGreaterThan(0);
    expect((await from(t, "203.0.113.8").post("/register", {})).status).toBe(200);
    vi.advanceTimersByTime(60 * 60_000);
    expect((await busy.post("/register", {})).status).toBe(200);
  });

  test("downloads, uploads and conflicts share one allowance", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const busy = from(t, "203.0.113.7");
    const token = await busy.player();
    const big = "b".repeat(3 * 1024 * 1024);
    await busy.post("/saves/push", { key: "big", baseRevision: 0, json: big }, token);
    await busy.post("/saves/push", { key: "small", baseRevision: 0, json: "s" }, token);
    const load = (key: string, revision?: number) => busy.post("/saves/load", { key, revision }, token);
    let sent = 1;
    while ((await load("big")).status === 200) sent++;
    expect(sent).toBe(16); // 48 of the 50 MiB
    expect((await load("big")).status).toBe(429);
    const stale = { key: "big", baseRevision: 0, json: "x" };
    expect((await busy.post("/saves/push", stale, token)).status).toBe(429);
    expect((await busy.post("/saves/delete", stale, token)).status).toBe(429);
    // A new player on the same connection gets no fresh allowance.
    const other = await busy.player();
    expect((await busy.post("/saves/push", { ...stale, json: big }, other)).status).toBe(429);
    // Small saves, checks for changes and other connections carry on.
    expect((await load("small")).status).toBe(200);
    expect((await load("big", 1)).body.unchanged).toBe(true);
    expect((await from(t, "198.51.100.1").post("/saves/load", { key: "big" }, token)).status).toBe(200);
  });

  test("one connection can only take so much new space a day", async () => {
    vi.useFakeTimers();
    const { t } = setup();
    const busy = from(t, "203.0.113.7");
    const big = "b".repeat(3 * 1024 * 1024);
    const save = (token: string, json: string, baseRevision = 0) =>
      busy.post("/saves/push", { key: "big", baseRevision, json }, token);
    const first = await busy.player();
    expect((await save(first, big)).status).toBe(200);
    for (let i = 0; i < 7; i++) expect((await save(await busy.player(), big)).status).toBe(200);
    vi.advanceTimersByTime(60 * 60 * 1000); // Refills the hourly allowance, but not the daily one
    expect((await save(await busy.player(), big)).status).toBe(429);
    // Saving over the same space, small saves and other connections carry on.
    expect((await save(first, "c".repeat(big.length), 1)).status).toBe(200);
    expect((await save(await busy.player(), "small")).status).toBe(200);
    const calm = from(t, "203.0.113.8");
    expect((await calm.post("/saves/push", { key: "big", baseRevision: 0, json: big }, await calm.player())).status).toBe(200);
  });

  test("one connection can't use up everyone's link attempts", async () => {
    const { t } = setup();
    const busy = from(t, "203.0.113.7");
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) {
      codes.push((await busy.post("/link/redeem", { code: "WRONGONE" }, await busy.player())).status);
    }
    expect(codes.filter((status) => status === 404)).toHaveLength(20);
    expect(codes.slice(20)).toEqual([429, 429, 429, 429, 429]);
    const calm = from(t, "203.0.113.8");
    expect((await calm.post("/link/redeem", { code: "WRONGONE" }, await calm.player())).status).toBe(404);
  });

  test("addresses are grouped by home network and never stored", async () => {
    expect(connectionOf("203.0.113.7")).toBe("203.0.113.7");
    expect(connectionOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(connectionOf("2001:0DB8:0:1::5")).toBe("2001:db8:0:1");
    expect(connectionOf("2001:db8::1:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:0:1");
    expect(connectionOf("2001:db8:0:1:ffff:1:2:3")).toBe("2001:db8:0:1");
    expect(connectionOf("::1")).toBe("0:0:0:0");
    const { t } = setup();
    const limit = vi.spyOn(RateLimiter.prototype, "limit");
    await from(t, "203.0.113.7").player();
    expect(JSON.stringify(limit.mock.calls.map((call) => call.slice(1)))).not.toContain("203.0.113.7");
    limit.mockRestore();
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

  test("a lost device can be unlinked, along with any code it could use", async () => {
    const { player, push, load, post } = setup();
    const [first, stranger] = [await player(), await player()];
    await push(first, '{"coins":7}');
    const { code } = (await post("/link/create", {}, first)).body;
    const lost = (await post("/link/redeem", { code }, await player())).body.token;
    const waiting = (await post("/link/create", {}, lost)).body.code;
    expect((await post("/devices/unlink-others", {}, first)).body).toEqual({ unlinked: 1 });
    expect((await load(lost)).status).toBe(401);
    expect((await post("/link/redeem", { code: waiting }, await player())).status).toBe(404);
    expect((await load(first)).body.json).toBe('{"coins":7}');
    expect((await load(stranger)).status).toBe(200); // Other players keep their devices
    expect((await post("/devices/unlink-others", {}, first)).body).toEqual({ unlinked: 0 });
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
      post("/scores/submit", { board: "earth-guard", name, score }, token);
    expect((await submit(ada, " Ada ", 10)).body).toEqual({ best: 10, improved: true });
    expect((await submit(ada, "Ada", 4)).body).toEqual({ best: 10, improved: false });
    await submit(sam, "Sam", 12);
    const top = await post("/scores/top", { board: "earth-guard", limit: 10 }, ada);
    expect(top.body.entries).toEqual([
      { name: "Sam", score: 12, you: false },
      { name: "Ada", score: 10, you: true },
    ]);
  });

  test("closed boards, bad names and bad limits are refused", async () => {
    const { player, post } = setup();
    const token = await player();
    const submit = (body: object) =>
      post("/scores/submit", { board: "earth-guard", name: "Ada", score: 1, ...body }, token);
    expect((await submit({ board: "secret" })).status).toBe(403);
    for (const bad of [{ name: " " }, { name: "x".repeat(25) }, { name: "a\nb" }, { score: null }, { score: "9" }]) {
      expect((await submit(bad)).status).toBe(400);
    }
    // Names that hide or reverse text, and scores that would break a leaderboard.
    for (const name of ["\u202Eadb", "A\u200Bda", "\u200D", "\uFEFFAda\u2066"]) {
      expect((await submit({ name })).status).toBe(400);
    }
    expect((await submit({ score: 1e308 })).status).toBe(400);
    for (const name of ["José", "阿达", "عادل", "👩‍🚀", "<b>"]) {
      expect((await submit({ name })).status).toBe(200);
    }
    vi.stubEnv("CLIENT_BOARDS", "");
    expect((await submit({})).status).toBe(403);
    expect((await post("/scores/top", { board: "earth-guard", limit: 51 }, token)).status).toBe(400);
  });

  test("a board can refuse scores that are too high", async () => {
    vi.stubEnv("CLIENT_BOARDS", "earth-guard: 5000, daily");
    const { player, post } = setup();
    const token = await player();
    const submit = async (board: string, score: number) =>
      (await post("/scores/submit", { board, name: "Ada", score }, token)).status;
    expect(await submit("earth-guard", 5000)).toBe(200);
    expect(await submit("earth-guard", 5001)).toBe(400);
    expect(await submit("daily", 5001)).toBe(200);
    vi.stubEnv("CLIENT_BOARDS", "earth-guard:lots");
    await expect(submit("earth-guard", 1)).rejects.toThrow("CLIENT_BOARDS has a bad highest score");
  });

  test("trusted code can list who holds the most", async () => {
    const { t, player, push } = setup();
    await player(); // Never saved, so left out
    await push(await player(), "small");
    await push(await player(), "x".repeat(5000));
    const rows = await t.query(api.players.largest, { limit: 10 });
    expect(rows.map((row) => row.bytes)).toEqual([5000, 5]);
    expect(await t.query(api.players.largest, { limit: 1 })).toHaveLength(1);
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
