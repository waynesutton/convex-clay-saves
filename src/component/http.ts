import { httpRouter } from "convex/server";
import { internal } from "./_generated/api.js";
import type { Id } from "./_generated/dataModel.js";
import { env, httpAction, type ActionCtx } from "./_generated/server.js";
import { MAX_REQUEST_CHARS, MAX_SAVE_BYTES, MAX_TOP } from "./constants.js";
import {
  newLinkCode,
  newToken,
  normalizeLinkCode,
  sha256,
} from "./crypto.js";
import { runMutation } from "./retry.js";
import { isKey, isRevision, isScore, isText, parseName } from "./validate.js";

type Body = Record<string, unknown>;

/** Clay checks replies against fixed types, so absent fields are left out, never null. */
function reply(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

const badRequest = (message: string) =>
  reply(400, { code: "bad_request", message });

type Failure =
  | { status: "bad_token" }
  | { status: "bad_code" }
  | { status: "rate_limited"; retryAfterMs: number }
  | { status: "too_large"; message: string }
  | { status: "storage_full" };

function fail(result: Failure): Response {
  switch (result.status) {
    case "bad_token":
      return reply(401, { code: "bad_token", message: "Unknown player token" });
    case "bad_code":
      return reply(404, {
        code: "bad_code",
        message: "That code is wrong, used or expired",
      });
    case "rate_limited":
      return reply(429, {
        code: "rate_limited",
        message: "Too many requests",
        retryAfterMs: result.retryAfterMs,
      });
    case "too_large":
      return reply(413, { code: "too_large", message: result.message });
    // Not a 429: waiting doesn't help, so clients must not treat it as a rate limit.
    case "storage_full":
      return reply(507, {
        code: "storage_full",
        message: "Cloud storage for this game is full",
      });
  }
}

type StoredSave = {
  revision: number;
  deleted: boolean;
  updatedAt: number;
  json?: string;
  storageId?: Id<"_storage">;
};

/** Returns null if a newer push replaced the file after we read the row. */
async function readSave(ctx: ActionCtx, save: StoredSave) {
  const { revision, deleted, updatedAt, storageId } = save;
  let json = save.json;
  if (storageId !== undefined) {
    const blob = await ctx.storage.get(storageId);
    if (blob === null) return null;
    json = await blob.text();
  }
  return { revision, deleted, updatedAt, json };
}

async function conflict(
  ctx: ActionCtx,
  tokenHash: string,
  key: string,
  save: StoredSave,
): Promise<Response> {
  let cloud = await readSave(ctx, save);
  if (cloud === null) {
    const again = await runMutation(ctx, internal.saves.load, { tokenHash, key });
    if (again.status !== "ok") return fail(again);
    cloud = await readSave(ctx, again.save);
  }
  if (cloud === null) throw new Error("Save file is missing");
  return reply(409, {
    code: "conflict",
    message: "The cloud save changed on another device",
    ...cloud,
  });
}

const http = httpRouter();

function post(
  path: string,
  handler: (ctx: ActionCtx, body: Body, request: Request) => Promise<Response>,
) {
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, request) => {
      if (Number(request.headers.get("Content-Length")) > MAX_REQUEST_CHARS) {
        return fail({ status: "too_large", message: "Request is too large" });
      }
      const text = await request.text();
      if (text.length > MAX_REQUEST_CHARS) {
        return fail({ status: "too_large", message: "Request is too large" });
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return badRequest("Body must be JSON");
      }
      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return badRequest("Body must be a JSON object");
      }
      return await handler(ctx, body as Body, request);
    }),
  });
}

/** The player always comes from the bearer token, never from the body. */
function postAsPlayer(
  path: string,
  handler: (ctx: ActionCtx, body: Body, tokenHash: string) => Promise<Response>,
) {
  post(path, async (ctx, body, request) => {
    const match = /^Bearer ([0-9a-f]{64})$/.exec(
      request.headers.get("Authorization") ?? "",
    );
    if (match === null) return fail({ status: "bad_token" });
    return await handler(ctx, body, await sha256(match[1]));
  });
}

post("/register", async (ctx) => {
  const token = newToken();
  const result = await runMutation(ctx, internal.players.register, {
    tokenHash: await sha256(token),
  });
  return result.status === "ok" ? reply(200, { token }) : fail(result);
});

postAsPlayer("/player/delete", async (ctx, _body, tokenHash) => {
  const result = await runMutation(ctx, internal.players.removeByToken, {
    tokenHash,
  });
  return result.status === "ok" ? reply(200, { deleted: true }) : fail(result);
});

postAsPlayer("/saves/list", async (ctx, _body, tokenHash) => {
  const result = await ctx.runQuery(internal.saves.list, { tokenHash });
  return result.status === "ok"
    ? reply(200, { saves: result.saves })
    : fail(result);
});

postAsPlayer("/saves/load", async (ctx, { key, revision }, tokenHash) => {
  if (!isKey(key)) return badRequest("Invalid key");
  if (revision !== undefined && !isRevision(revision)) {
    return badRequest("Invalid revision");
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await runMutation(ctx, internal.saves.load, {
      tokenHash,
      key,
      knownRevision: revision,
    });
    if (result.status !== "ok") return fail(result);
    const save = await readSave(ctx, result.save);
    if (save !== null) {
      const { found, unchanged } = result;
      return reply(200, { found, unchanged, ...save });
    }
  }
  throw new Error("Save file is missing");
});

postAsPlayer("/saves/push", async (ctx, body, tokenHash) => {
  const { key, baseRevision, json } = body;
  if (!isKey(key)) return badRequest("Invalid key");
  if (!isRevision(baseRevision)) return badRequest("Invalid baseRevision");
  if (!isText(json)) return badRequest("json must be valid text");
  const size = new TextEncoder().encode(json).length;
  if (size > MAX_SAVE_BYTES) {
    return fail({ status: "too_large", message: "Save is over 3 MiB" });
  }
  const result = await runMutation(ctx, internal.saves.push, {
    tokenHash,
    key,
    baseRevision,
    json,
    contentHash: await sha256(json),
    size,
  });
  if (result.status === "conflict") {
    return await conflict(ctx, tokenHash, key, result.save);
  }
  if (result.status !== "ok") return fail(result);
  const { revision, updatedAt } = result;
  return reply(200, { revision, updatedAt });
});

postAsPlayer("/saves/delete", async (ctx, { key, baseRevision }, tokenHash) => {
  if (!isKey(key)) return badRequest("Invalid key");
  if (!isRevision(baseRevision)) return badRequest("Invalid baseRevision");
  const result = await runMutation(ctx, internal.saves.remove, {
    tokenHash,
    key,
    baseRevision,
  });
  if (result.status === "conflict") {
    return await conflict(ctx, tokenHash, key, result.save);
  }
  if (result.status !== "ok") return fail(result);
  const { revision, updatedAt } = result;
  return reply(200, { revision, updatedAt });
});

postAsPlayer("/link/create", async (ctx, _body, tokenHash) => {
  const code = newLinkCode();
  const result = await runMutation(ctx, internal.links.create, {
    tokenHash,
    codeHash: await sha256(code),
  });
  return result.status === "ok"
    ? reply(200, { code, expiresAt: result.expiresAt })
    : fail(result);
});

postAsPlayer("/link/redeem", async (ctx, { code }, tokenHash) => {
  if (!isText(code) || code.length > 32) return badRequest("Invalid code");
  const token = newToken();
  const result = await runMutation(ctx, internal.links.redeem, {
    tokenHash,
    codeHash: await sha256(normalizeLinkCode(code)),
    newTokenHash: await sha256(token),
  });
  return result.status === "ok" ? reply(200, { token }) : fail(result);
});

postAsPlayer("/devices/unlink-others", async (ctx, _body, tokenHash) => {
  const result = await runMutation(ctx, internal.players.unlinkOthers, { tokenHash });
  return result.status === "ok" ? reply(200, { unlinked: result.unlinked }) : fail(result);
});

/** The highest score games may post to each open board. Throws on a typo, so it can't remove the limit. */
function clientBoards(): Map<string, number> {
  const boards = new Map<string, number>();
  for (const entry of (env.CLIENT_BOARDS ?? "").split(",")) {
    const [board, highest] = entry.split(":").map((part) => part.trim());
    if (board === "") continue;
    const limit = highest === undefined ? Infinity : Number(highest);
    if (highest === "" || Number.isNaN(limit)) {
      throw new Error(`CLIENT_BOARDS has a bad highest score: "${entry.trim()}"`);
    }
    boards.set(board, limit);
  }
  return boards;
}

postAsPlayer("/scores/submit", async (ctx, body, tokenHash) => {
  const { board, score } = body;
  const name = parseName(body.name);
  if (!isKey(board)) return badRequest("Invalid board");
  if (name === null) return badRequest("Name must be 1 to 24 characters");
  if (!isScore(score)) return badRequest("Invalid score");
  const highest = clientBoards().get(board);
  if (highest === undefined) {
    return reply(403, {
      code: "board_closed",
      message: "This board does not accept scores from games",
    });
  }
  if (score > highest) return badRequest("That score is too high for this board");
  const result = await runMutation(ctx, internal.scores.submitByToken, {
    tokenHash,
    board,
    name,
    score,
  });
  if (result.status !== "ok") return fail(result);
  return reply(200, { best: result.best, improved: result.improved });
});

postAsPlayer("/scores/top", async (ctx, { board, limit }, tokenHash) => {
  if (!isKey(board)) return badRequest("Invalid board");
  if (!isRevision(limit) || limit < 1 || limit > MAX_TOP) {
    return badRequest("limit must be 1 to 50");
  }
  const result = await ctx.runQuery(internal.scores.topByToken, {
    tokenHash,
    board,
    limit,
  });
  return result.status === "ok"
    ? reply(200, { entries: result.entries })
    : fail(result);
});

export default http;
