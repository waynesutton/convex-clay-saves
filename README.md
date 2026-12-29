# Clay cloud saves

Online saves, device linking and leaderboards for [Clay Engine](https://docs.clayengine.com) games, as a [Convex component](https://docs.convex.dev/components/overview).

Games save to local storage first, so they work offline. `sync()` then exchanges saves with Convex.

## Run the demo

You need Node.js and Clay 0.5.14 or later.

```bash
npm install
```

Start Convex and leave it running. Without a Convex login, this uses a backend on your own machine.

```bash
npm run dev
```

In a second terminal, point the demo at that backend and play:

```bash
npm run demo:host
```

```bash
clay run --project-root demo
```

To act as a second device, give it another save folder:

```bash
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
| `error` | See `message` |

The helper also exports `createLinkCode`, `redeemLinkCode`, `submitScore`, `topScores`, `deletePlayer` and `startNewPlayer`.

## Use it from your Convex functions

```ts
import { ClaySaves } from "convex-clay-saves";
import { components } from "./_generated/api";

const claySaves = new ClaySaves(components.claySaves);
```

`claySaves` has `getPlayerId`, `submitScore`, `topScores`, `removeScore` and `deletePlayer`. They trust the caller, so check permissions first. [example/convex/leaderboard.ts](example/convex/leaderboard.ts) has a live leaderboard query.

## Limits

| Limit | Value |
| --- | --- |
| One save | 3 MiB |
| Keys per player, including deleted ones | 32 |
| Total per player | 8 MiB |
| Linked devices | 10. Another one unlinks the oldest. |
| Writes per player | 30 saves and 10 scores a minute |
| New players | 300 a minute per deployment |

Change them in `src/component/constants.ts`.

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
