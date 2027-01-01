# Start here

This is a working v1 of Clay cloud saves on Convex: the component, the Clay helper and the Earth Guard demo, a small Space Invaders style game with three rounds: easy, medium and hard.

## Prompt for Threadbear

```text
Set up the project in this folder. Read THREADBEAR.md, README.md and BUILD-BRIEF.md first.

1. Start a git repo and commit the files as they are.
2. Run npm install, then npm run check.
3. Run npm run dev, and in a second terminal npm run test:clay. Show me the results.
4. Ask me which Convex project to use for a cloud dev deployment. Then work through "Left to do" in THREADBEAR.md.

Use the current Convex and Clay docs over memory. Ask me before publishing to npm, deploying to production or publishing the demo.
```

## Tested

On 28 December 2026 with Clay 0.5.14 and Convex 1.52, on a Mac against a local Convex backend. The storage limit was added and tested on 29 December, with Clay 0.6.1 against a cloud dev deployment. So were Earth Guard and the limits for each connection, which came out of a security review the same day. The full set passed again on Clay 0.6.2 that night, before 0.1.1. It passed again on Clay 0.6.3 on 30 December on Clay 0.6.4 on 31 December and on Clay 0.6.6 on 1 January 2027, against a cloud dev deployment.

- Twelve saves syncing at once, which is more than Clay allows: the extra ones report `rate-limited`, not `offline`
- 36 backend tests: retries after write conflicts, player isolation, conflicts, lost replies, 64 KiB cutoff, file cleanup, limits for players and connections, shared storage, link codes, scores and player deletion
- 60 players joining, then saving, at the same moment
- 40 players on one connection joining, saving and loading at the same moment
- The helper inside Clay: offline play, conflicts both ways, saving during a sync, 200 KB saves, linking and deletion
- A macOS desktop build of the first demo, Orb Run, which Earth Guard replaced: launches, registers a player and reaches the backend
- The packed component in a new Convex project: installs, saves and loads
- Earth Guard as two devices: play, post a score, link, play offline, get a conflict, choose a save

## Left to do

- [x] **Run the demo against a cloud Convex deployment.** Passed on 29 December 2026 with Clay 0.6.1, using `npm run test:clay -- <url>`.
- [ ] Play a full round in a desktop build, then try Windows, Linux and mobile
- [x] **Ask the Clay team whether games sent with `clay publish` keep `network.httpHosts` access.** They do, the team said on 31 December 2026. The host must match exactly and is fixed at publish.
- [ ] Check that the rate limits in `src/component/constants.ts` suit a real launch
- [x] **Publish to npm.** Version 0.1.0 went out on 29 December 2026.

## Changes from the brief

- `startNewPlayer()` is new. It lets a device recover after it has been unlinked.
- The package also exports `ClaySaves`, for trusted server code. Its `getPlayerId` turns a player's token into an ID, which trusted score posting needs.
- Equal saves on two devices count as synced, not as a conflict.
- All saves in a game share a storage limit, 250 MB by default. A full game reports `full`, and `storageUsage` shows how much is used.
- New players, link attempts and save data also have limits for each connection, so one person can't use up everyone's share.
- The demo is Earth Guard. The brief's Orb Run was replaced on 29 December 2026.
- `unlinkOtherDevices()` signs out a lost device. `largestPlayers` finds who is using the space. A board can have a highest believable score.
- The docs site is `docs/index.html`, served by GitHub Pages from `main`.
- A device that already has the current save no longer downloads it again.

## Working on the component

The example app runs the built `dist/` folder, not `src/`. `npm run dev` builds first. After editing `src/` while it's running, run `npm run build`.

## Known issue in Clay 0.5.14

Async functions that capture React state setters fail with "internal compiler error". The demo keeps that work in `demo/src/ui/requests.ts`. It's worth reporting to the Clay team.
