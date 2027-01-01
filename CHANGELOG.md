# Changelog

What changed for people using `convex-clay-saves`, newest first. The Clay docs and the newest Clay version are checked every three days, and anything that affects this component is listed here.

Last checked on 1 January 2027. Tested with Clay 0.6.6, the newest version.

## Guide update (1 January 2027)

No code changed and there is no new version.

### Changed

- The note on saving as the game closes now matches Clay 0.6.6, where quitting a desktop game that has focus fires `blur`.
- Clay 0.6.6 adds player accounts with sign-in tokens. The component doesn't use them yet, so devices are still linked with a one-time code.

## Guide update (31 December 2026)

No code changed and there is no new version. These come from the Clay team's answers to our questions.

### Added

- The guide says published Clay games keep their server access, so cloud saves work after `clay publish`. List your production address before you publish.
- The guide explains why a save as the game closes can be lost on desktop, and how a Quit button should save first.
- The security list asks you to tell players what the game stores online.

## 0.1.2 (30 December 2026)

No code changed, so there is nothing to copy into your game again.

### Added

- The readme and docs now say the component is in alpha.
- The demo game has a Quit button on its title screen.
- The demo can run with no server, with saves kept on the device: `npm run demo:host -- local`.
- `npm run demo:publish-copy` makes a no-server copy of the demo, ready to publish in the Clay app.
- The guide says that signed packages also need the same signing key to keep their saves.

## 0.1.1 (29 December 2026)

To get the fix, update the package, then copy [`clay/claySaves.ts`](clay/claySaves.ts) into your game again.

### Fixed

- Syncing more than eight saves at once no longer reports `offline` to a player who is online. Clay runs eight requests at a time, and the extra ones now return `rate-limited`, so you know to try again.

### Added

- The guide lists two of Clay's own limits: eight requests at once, and 16 MiB for everything a game stores on a device.
- The guide explains why a game should keep its `gameId`.
- A 20 second demo video.

### Changed

- The demo game has easy, medium and hard rounds instead of two levels.
- The README has the npm install steps. In 0.1.0 it said the package wasn't on npm yet.

## 0.1.0 (29 December 2026)

The first release.

- Online saves for any Clay Engine game. They're stored on the device first, so games work offline.
- `sync()` sends a save or fetches a newer one. If both changed, the player picks which to keep.
- Device linking with a one-time code, for up to 10 devices. `unlinkOtherDevices()` signs out a lost one.
- Leaderboards, with a highest believable score for each board.
- A storage cap of 250 MB per game and 8 MB per player. Both can be changed, and your Convex logs warn you before it's full.
- Limits for each player and each connection, so one person can't use up everyone's share.
- `ClaySaves`, for posting scores and managing players from your own Convex functions.
- Earth Guard, a demo game you can run from the repo.
