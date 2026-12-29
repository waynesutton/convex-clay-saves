# Build brief: Clay cloud saves on Convex

A Convex component that gives Clay Engine games online saves and leaderboards, plus a demo game that proves it works.

- **Working package name:** `convex-clay-saves` (no npm package had this name on 28 Dec 2026)
- **Component name:** `claySaves`
- **Status:** v1 is built. This is the original design. See `THREADBEAR.md` for what is tested and what is left.

## 1. Why build it

Clay's [`storage`](https://docs.clayengine.com/services/storage) saves to local disk. Its docs offer Steam Auto-Cloud for sync, and the Clay team says they have no online option of their own. Developers can bring their own HTTP service.

A [Convex component](https://docs.convex.dev/components/overview) fits because it carries its own tables, file storage, functions and HTTP routes, and installs from npm or a local folder.

**Done means:** a developer installs the component, copies one file into their Clay game, and a player's save follows them to a second machine.

## 2. What gets built

| Piece | Where it runs | Job |
| --- | --- | --- |
| Component | Developer's Convex deployment | Stores players, saves and scores. Serves the HTTP routes. |
| Clay helper, `claySaves.ts` | Inside the game | Saves locally first, then syncs over `fetch`. |
| Demo game, Orb Run | Clay | Shows saving, linking a second device, conflicts and a leaderboard. |

### Repo layout

Start from `npx create-convex@latest --component`, then add the two Clay folders.

```text
src/component/          convex.config.ts, schema.ts, http.ts, players.ts, saves.ts, links.ts, scores.ts
example/convex/         Backend that installs the component. The demo uses it.
clay/claySaves.ts       The helper developers copy into their game
demo/                   Orb Run, a Clay project
```

Keep one source for the helper. Add a script that copies `clay/claySaves.ts` to `demo/src/cloud/claySaves.ts`, and a check that fails if they differ.

## 3. Facts to design around

### Tested on Clay 0.5.14 with a scratch game and a local server

- `fetch` accepts `method: "POST"`, custom headers and a string body. An `Authorization` header arrived intact.
- A 409 response resolves normally with `status` 409. It does not throw.
- **`JSON.parse<T>` inside a generic function fails to compile.** The game must supply a reader and writer for its own save type.
- **Async methods on a generic class fail to compile.** Sync has to be a plain async function that takes a key.
- The API shape in section 5 compiles and runs: a generic class with synchronous methods, plus separate async functions.
- A host missing from `clay.json` makes `fetch` reject with "not allowed by network.httpHosts".

### From the Clay docs

- `storage` holds 16 MiB across all keys, and `set` writes to disk before returning.
- `fetch` allows 8 MiB each way, 30 seconds and eight requests at once. Hosts must be listed in `clay.json`, with no wildcards.
- `JSON.parse<T>` throws on missing required fields and drops extra ones. Keep the player's save as an opaque string on the server.
- npm packages are skipped, and `new Promise`, `any`, `unknown` and custom `Error` classes are rejected. The full list is in [language limits](https://docs.clayengine.com/typescript/language-limits).

### From the Convex docs

- Component HTTP routes are off until the app passes an `httpPrefix`.
- Component functions cannot use `ctx.auth` or read the app's environment variables. A component can declare its own.
- Documents max out at 1 MiB. A mutation can read 16 MiB and write 16 MiB.
- A mutation can store a file and write its ID in the same transaction.

## 4. Component

### Install

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import claySaves from "convex-clay-saves/convex.config.js";

const app = defineApp();
app.use(claySaves, {
  httpPrefix: "/clay/",
  env: { CLIENT_BOARDS: "orb-run" },
});
export default app;
```

`CLIENT_BOARDS` is an optional comma-separated list of leaderboards that game clients may post to. Leave it out and client score posts are refused.

The component uses `@convex-dev/rate-limiter` as a child component.

### Schema

Every table also has Convex's `_id` and `_creationTime`.

**`players`**: one row per player, with no extra fields in v1.

**`tokens`**: one row per linked device.

| Field | Type | Notes |
| --- | --- | --- |
| `playerId` | id of `players` | |
| `tokenHash` | string | SHA-256 of the token. Never store or log the token. |

Indexes: `by_token_hash` (`tokenHash`), `by_player` (`playerId`)

**`saves`**: one row per player and key.

| Field | Type | Notes |
| --- | --- | --- |
| `playerId` | id of `players` | |
| `key` | string | 1 to 64 characters: letters, digits, `.`, `_`, `-` |
| `revision` | number | Starts at 1 and rises by 1 on each accepted write |
| `json` | optional string | Used when the save is 64 KiB or less |
| `storageId` | optional id of `_storage` | Used when the save is larger |
| `contentHash` | string | SHA-256 of the save, computed on the server. Empty for a deleted save. |
| `size` | number | UTF-8 bytes |
| `deleted` | boolean | A deleted save keeps its row so other devices learn about it |
| `updatedAt` | number | Server time |

Index: `by_player_and_key` (`playerId`, `key`)

The 64 KiB cutoff lets a mutation read all of a player's rows to check their quota: 32 rows at 64 KiB is 2 MiB.

**`linkCodes`**: short-lived codes for adding a device.

| Field | Type | Notes |
| --- | --- | --- |
| `playerId` | id of `players` | |
| `codeHash` | string | SHA-256 of the code |
| `expiresAt` | number | 10 minutes after creation |

Indexes: `by_code_hash` (`codeHash`), `by_player` (`playerId`)

**`scores`**: each player's best score on each board.

| Field | Type | Notes |
| --- | --- | --- |
| `board` | string | Same character rules as a save key |
| `playerId` | id of `players` | |
| `name` | string | 1 to 24 characters after trimming |
| `score` | number | Finite. Higher is better. |

Indexes: `by_board_and_score` (`board`, `score`), `by_board_and_player` (`board`, `playerId`), `by_player` (`playerId`)

### Limits

| Limit | Value |
| --- | --- |
| One save | 3 MiB, leaving room for JSON escaping under Clay's 8 MiB cap |
| Keys per player, including deleted ones | 32 |
| Total per player | 8 MiB |
| Devices per player | 10. Linking another removes the oldest token. |
| Save writes | 30 a minute per player |
| Score posts | 10 a minute per player |
| New players | 300 a minute per deployment |
| Link attempts | 5 per 10 minutes per player, 60 a minute per deployment |

These are starting values. Keep them together in one constants file.

### HTTP routes

Paths sit under the prefix, for example `https://happy-animal-123.convex.site/clay/saves/push`.

- Every route is a POST with a JSON body, so keys and tokens stay out of URLs.
- Every route except `/register` needs `Authorization: Bearer <token>`.
- The player always comes from the token. Ignore any player ID in the body.
- Leave empty fields out. Never send `null`, because Clay checks replies against a fixed type.

| Route | Body | Success reply |
| --- | --- | --- |
| `/register` | `{}` | `{ token }` |
| `/saves/list` | `{}` | `{ saves: [{ key, revision, size, deleted, updatedAt }] }` |
| `/saves/load` | `{ key }` | `{ found, revision, deleted, json?, updatedAt? }`. Revision is 0 if not found. |
| `/saves/push` | `{ key, baseRevision, json }` | `{ revision, updatedAt }` |
| `/saves/delete` | `{ key, baseRevision }` | `{ revision, updatedAt }` |
| `/link/create` | `{}` | `{ code, expiresAt }` |
| `/link/redeem` | `{ code }` | `{ token }` |
| `/scores/submit` | `{ board, name, score }` | `{ best, improved }` |
| `/scores/top` | `{ board, limit }` | `{ entries: [{ name, score, you }] }`. Limit is 1 to 50. |
| `/player/delete` | `{}` | `{ deleted: true }` |

Errors reply with `{ code, message }`:

| Status | Code | When |
| --- | --- | --- |
| 400 | `bad_request` | Invalid body, key, name or score |
| 401 | `bad_token` | Token missing or unknown |
| 403 | `board_closed` | Board is not in `CLIENT_BOARDS` |
| 404 | `bad_code` | Link code is wrong, used or expired. Give the same reply for all three. |
| 409 | `conflict` | Also returns `{ revision, deleted, json?, updatedAt }` for the cloud copy |
| 413 | `too_large` | Over a save or player quota |
| 429 | `rate_limited` | Also returns `{ retryAfterMs }` |

### Rules the backend must follow

1. **Writes check the revision.** Accept a push or delete only when `baseRevision` equals the stored revision, or is 0 with no stored row. Otherwise return 409. Check and write in one mutation.
2. **Retries are safe.** If the pushed content hash matches the stored save, return success with the current revision. This covers a reply lost on the way back. Treat deleting an already deleted save the same way.
3. **Tokens are strong.** Generate 32 bytes with `crypto.getRandomValues` in the HTTP action. Return the token once.
4. **Link codes work once.** Use 8 characters from a 32-character alphabet without lookalikes. Creating a code removes the player's previous one. Redeeming deletes the code and adds the token in one mutation.
5. **File storage stays clean.** Store the new file, update the row and delete the old file in one mutation. If a load finds its file already replaced, read the row again once.
6. **Player deletion is complete.** Remove the player's saves, files, tokens, codes and scores.

### Functions the app can call

| Function | Use |
| --- | --- |
| `scores.submit` | Trusted server code posts a score to any board |
| `scores.top` | Live leaderboard on a website |
| `scores.remove` | Moderation |
| `players.remove` | Support and privacy requests |

Keep token lookup and save functions internal to the component.

## 5. Clay helper API

One file, `claySaves.ts`, that imports only from `clay`.

```ts
// Setup
configure(options: { url: string }): void

// Typed local save. Never touches the network.
class Slot<T> {
  constructor(options: {
    key: string;
    fallback: () => T;
    read: (json: string) => T;
    write: (value: T) => string;
  })
  get(): T
  set(value: T): void
  hasConflict(): boolean
  getCloudCopy(): T        // Call only when hasConflict() is true
}

// Network
sync(key: string): Promise<SyncResult>
resolve(key: string, keep: "local" | "cloud"): void
createLinkCode(): Promise<LinkCodeResult>
redeemLinkCode(code: string): Promise<ActionResult>
submitScore(board: string, name: string, score: number): Promise<ActionResult>
topScores(board: string, limit: number): Promise<TopScoresResult>
deletePlayer(): Promise<ActionResult>
```

Usage in a game:

```ts
interface Save { coins: number; level: number; }

const save = new Slot<Save>({
  key: "save",
  fallback: () => ({ coins: 0, level: 1 }),
  read: (json) => JSON.parse<Save>(json),
  write: (value) => JSON.stringify(value),
});
```

`SyncResult` is `{ status, message }`. Status is one of `"synced"`, `"pulled"`, `"conflict"`, `"offline"`, `"rate-limited"`, `"busy"` or `"error"`. Network functions return a result and never throw for expected failures.

### What it stores locally

| Storage key | Contents |
| --- | --- |
| `clay-cloud:session` | Token |
| `clay-cloud:slot:<key>` | Save JSON, last synced revision, `dirty` flag and a local change counter |
| `clay-cloud:conflict:<key>` | Cloud copy, held until the player chooses |

The token is plain text in the player's save folder. Anyone who copies that folder can use the save. State this in the README.

### How sync works

1. Register if there is no token.
2. If the slot is dirty, push it with the last synced revision.
3. If it is clean, load it and take the cloud copy when its revision is higher.
4. On 409, keep the local save, store the cloud copy and return `"conflict"`. Further syncs return `"conflict"` until `resolve` is called.
5. After a push succeeds, clear `dirty` only if the change counter has not moved. The player may have saved again while the request was running.

A host missing from `clay.json` returns `"error"` with Clay's message. Reporting it as `"offline"` would hide a setup mistake.

Allow one sync per key at a time and return `"busy"` for a second call. Keep the local slot when the token is rejected, and return `"error"`.

`resolve(key, "local")` takes the cloud revision as its base and marks the slot dirty. `resolve(key, "cloud")` replaces the local save. The game then calls `sync` again.

After `redeemLinkCode`, reset every slot's revision to 0. A device with its own progress then gets a conflict to choose from, so nothing is overwritten silently. This needs a stored list of known slot keys.

Call `sync` at launch and at checkpoints. Do not rely on syncing as the game closes.

## 6. Demo game: Orb Run

A 30-second, single-player round: move with WASD and collect orbs. Coins carry over between rounds, and the best round goes on the leaderboard. Keep the game simple so the saves are the focus.

### Screens

| Screen | Shows |
| --- | --- |
| Title | Coins, best score, Play, Leaderboard, Link a device |
| In game | Timer, orbs collected, sync status |
| Round over | Round score, new total, name entry for the leaderboard |
| Link a device | "Show a code" with its expiry, and "Enter a code" |
| Conflict | Both saves side by side: coins, best score. Buttons: "Keep this device" and "Keep cloud save". |
| Leaderboard | Top 10, with the player's row highlighted |

Sync status reads "Saved on this device", "Syncing", "Saved online", "Offline" or "Choose a save".

### Configuration

List the exact Convex host in `clay.json` and use the same host in `configure`.

```json
{
  "title": "Orb Run",
  "network": {
    "httpHosts": [{ "host": "happy-animal-123.convex.site", "ports": [443] }]
  }
}
```

### Two devices on one Mac

`CLAY_DATA_DIR` gives each run its own save folder, so one machine can act as two.

```bash
CLAY_DATA_DIR=/tmp/orb-a clay run --project-root demo
```

```bash
CLAY_DATA_DIR=/tmp/orb-b clay run --project-root demo
```

### Demo script

1. Play a round on device A. Status changes to "Saved online".
2. Create a link code on A and enter it on B. B shows A's coins.
3. Disconnect the network and play on both. Both keep working and show "Offline".
4. Reconnect. The first device to sync succeeds and the second shows the conflict screen.
5. Choose a save. Both devices match after the next sync.
6. Open the leaderboard, with the Convex dashboard beside it.

## 7. Build order

1. **Saves:** schema, tokens, `/register` and the save routes, with tests.
2. **Helper:** `Slot`, `sync` and `resolve`, run in Clay against a dev deployment.
3. **Linking:** link codes and the conflict path across two data folders.
4. **Scores:** submit, top list and `CLIENT_BOARDS`.
5. **Demo:** Orb Run screens and the script above.
6. **Docs:** README with setup, limits, security notes and the demo steps.

Stop after step 2 and confirm a deployed Convex backend works with a real Clay game before going further.

## 8. Acceptance checks

**Backend, with `convex-test`**

- [ ] One player's token cannot read, change or delete another player's data
- [ ] Two pushes from the same revision give one success and one 409
- [ ] Repeating a push whose reply was lost succeeds without raising the revision
- [ ] Saves just under and over 64 KiB both load back exactly, including emoji and quotes
- [ ] Replacing or deleting a large save leaves no unused file
- [ ] A link code fails after one use and after 10 minutes, with the same reply
- [ ] Oversized saves, extra keys and closed boards are refused
- [ ] Deleting a player removes every row and file

**Clay**

- [ ] `clay check` passes on the helper and demo
- [ ] The game starts, plays and saves with no network
- [ ] A save made during a sync is not lost
- [ ] The full demo script works against a deployed backend
- [ ] A desktop build made with `clay build` can sync

**Release**

- [ ] No tokens, link codes or deploy keys in logs, source or the demo build
- [ ] A fresh project can install the packed component and pass the save flow

Ask Wayne before publishing to npm, submitting to the component directory, deploying to production or publishing the demo. New games sent with `clay publish` are public by default.

## 9. Left out of v1

- **Real accounts.** These need route handlers that run in the developer's app, where `ctx.auth` works. Add them later as a package export.
- **Live updates in the game.** Clay's types have no WebSocket API.
- **Rank beyond the top 50.** Add `@convex-dev/aggregate` if players need "you are 4,812th".
- **Cheat prevention.** A modified client can post any score. Competitive games should post from trusted server code.
- **Automatic merging.** The player picks a save.
- **Lost devices.** With no linked device, an anonymous player cannot recover their save.

Using this together with Steam Auto-Cloud is untested. Steam would copy the token and sync state between machines, so the README should say to use one or the other.

## 10. Questions for the Clay team

1. Could `clay add` offer this helper? It already copies editable source into projects.
2. Is a verified player identity planned, such as a Steam auth ticket? None is documented.
3. Are WebSockets planned? They would allow Convex live updates in games.
4. Do games published through `clay publish` keep `network.httpHosts` access?

POST and custom headers no longer need asking. Both work in Clay 0.5.14.
