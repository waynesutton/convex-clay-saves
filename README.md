# Clay cloud saves

Online saves, device linking and leaderboards for [Clay Engine](https://docs.clayengine.com) games, as a [Convex component](https://docs.convex.dev/components/overview).

Games save to local storage first, so they work offline. `sync()` then exchanges saves with Convex.

## Run the demo

You need Node.js and Clay 0.5.14 or later. Run every command below from the `convex-clay-saves` folder, the one with `package.json` in it. Don't `cd` into `demo`.

**1. Get the code.**

```bash
git clone https://github.com/waynesutton/convex-clay-saves.git
cd convex-clay-saves
npm install
```

**2. Start Convex** and leave it running. Without a Convex login, this uses a backend on your own machine.

```bash
npm run dev
```

**3. Open a second terminal**, go to the same folder, and point the demo at your backend. You only need this once.

```bash
cd convex-clay-saves
npm run demo:host
```

**4. Play**, in that second terminal. `--project-root demo` tells Clay the game is in the `demo` folder.

```bash
clay run --project-root demo
```

**To act as a second device**, open a third terminal in the same folder and give the game another save folder:

```bash
cd convex-clay-saves
CLAY_DATA_DIR=/tmp/orb-b clay run --project-root demo
```

Choose **Link a device** on both, show a code on the first and enter it on the second.

## Add it to your own game

The package is not on npm yet. Run `npm pack` here and install the `.tgz` file in your Convex project.

**1. Install the component.**

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import claySaves from "convex-clay-saves/convex.config.js";

const app = defineApp();
app.use(claySaves, {
  httpPrefix: "/clay/",
  env: { CLIENT_BOARDS: "my-board" },
});
export default app;
```

`CLIENT_BOARDS` lists the leaderboards that games may post to, separated by commas. Leave it out to refuse scores from games.

**2. Copy `clay/claySaves.ts` into your game** and allow your Convex host in `clay.json`:

```json
{
  "title": "My Game",
  "network": { "httpHosts": [{ "host": "happy-animal-123.convex.site", "ports": [443] }] }
}
```

Use the `.convex.site` address, not `.convex.cloud`.

**3. Save and sync.**

```ts
import { Slot, configure, resolve, sync } from "./claySaves";

interface Save { coins: number; level: number; }

configure({ url: "https://happy-animal-123.convex.site/clay" });

const save = new Slot<Save>({
    key: "save",
    fallback: () => ({ coins: 0, level: 1 }),
    read: (json) => JSON.parse<Save>(json),
    write: (value) => JSON.stringify(value),
});

save.set({ coins: 10, level: 2 });
sync("save").then((result) => console.log(result.status));
```

Sync at launch and at checkpoints. Don't rely on syncing as the game closes.

| Status | Meaning |
| --- | --- |
| `synced` | This device and the cloud match |
| `pulled` | A newer cloud save replaced the local one. Read it again with `save.get()`. |
| `conflict` | Both changed. Show `save.get()` and `save.getCloudCopy()`, call `resolve("save", "local")` or `resolve("save", "cloud")`, then sync. |
| `offline` | No connection. The save is safe on this device. |
| `busy` | A sync is running, or the save changed during it. Sync again. |
| `rate-limited` | Too many requests. Try again shortly. |
| `full` | No cloud space left for this save. It's safe on this device, and only on this device, so tell the player. |
| `error` | See `message` |

The helper also exports `createLinkCode`, `redeemLinkCode`, `submitScore`, `topScores`, `deletePlayer` and `startNewPlayer`.

## Use it from your Convex functions

```ts
import { ClaySaves } from "convex-clay-saves";
import { components } from "./_generated/api";

const claySaves = new ClaySaves(components.claySaves);
```

`claySaves` has `getPlayerId`, `submitScore`, `topScores`, `removeScore`, `deletePlayer` and `storageUsage`. They trust the caller, so check permissions first. `storageUsage` is covered in [Convex plans and storage](#convex-plans-and-storage). [example/convex/leaderboard.ts](example/convex/leaderboard.ts) has a live leaderboard query.

## Convex plans and storage

Every project in a Convex team shares the plan's allowance, so a busy game can use up space your other apps need. All saves in a game are capped at **250 MB** by default, which is half of the Free plan's database space.

| Included, per team | Free and Starter | Pro |
| --- | --- | --- |
| Database storage | 0.5 GB | 50 GB |
| File storage | 1 GB | 100 GB |
| Function calls a month | 1 million | 25 million |
| Database I/O a month | 1 GB | 50 GB |
| Data egress a month | 1 GB | 50 GB |

Checked on 29 December 2026. See [Convex limits](https://docs.convex.dev/production/state/limits) for current numbers. Past these, Free can stop accepting writes, while Starter and Pro charge for the extra.

Saves up to 64 KiB go in the database and larger ones in file storage. The cap counts save data in both, but not Convex's own overhead, scores or player records.

**Change the cap** in `convex/convex.config.ts`. On Pro you might allow 5 GB:

```ts
env: { CLIENT_BOARDS: "my-board", MAX_TOTAL_MB: "5000", MAX_PLAYER_MB: "8" },
```

**When it fills up**, saves that need more space return `full` and stay on the device. Loading still works, and so do saves that don't grow. Deleting a save or a player frees space. Your Convex logs get a warning from about 80%, and one for each refused save.

**Check it** with [example/convex/storage.ts](example/convex/storage.ts), which calls `claySaves.storageUsage(ctx)`:

```bash
npx convex run storage:usage
```

**Function calls** usually run out before storage does. Each sync uses 2, so 1 million calls is about 500,000 syncs. Sync at checkpoints, never on a short timer.

The cap doesn't cover calls or bandwidth. For those, set [usage limits](https://docs.convex.dev/production/usage-limits) on your deployment, or a [spending limit](https://docs.convex.dev/dashboard/teams/teams#spending-limits) for the team. Convex's usage limits don't cover storage, so keep this cap too.

## Limits

| Limit | Value |
| --- | --- |
| One save | 3 MiB |
| Keys per player, including deleted ones | 32 |
| Total per player | 8 MiB. Set `MAX_PLAYER_MB` to change it. |
| Total for all players | 250 MiB. Set `MAX_TOTAL_MB` to change it. |
| Linked devices | 10. Another one unlinks the oldest. |
| Writes per player | 30 saves and 10 scores a minute |
| New players | 300 a minute per deployment |

The rest are fixed in `src/component/constants.ts`.

## Security

- Players are anonymous. **Losing the only linked device loses access to the online save.**
- The player's token is plain text in Clay's save folder. Anyone with that folder can use the save. Convex stores only a hash.
- A modified game can post any score. For competitive boards, leave them out of `CLIENT_BOARDS` and post from trusted server code.
- Link codes work once and expire after 10 minutes.
- Use this or Steam Auto-Cloud, not both. The combination is untested.

## Commands

| Command | Does |
| --- | --- |
| `npm run check` | Typecheck and backend tests |
| `npm run codegen` | Regenerate types after changing the component |
| `npm run helper:sync` | Copy the helper into the demo |
| `npm run demo:host -- <url>` | Point the demo at a deployment |
| `npm run test:clay` | Helper tests and a two-device playthrough. Needs `npm run dev` on a local backend, or add `-- <url>` to test a cloud dev deployment. |
