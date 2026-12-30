# Changelog

What changed for people using `convex-clay-saves`, newest first. The Clay docs and the newest Clay version are checked every three days, and anything that affects this component is listed here.

Last checked on 29 December 2026. Tested with Clay 0.6.1. Clay 0.6.2 is out and hasn't been tested yet.

## Not released yet

These are on GitHub and will be in the next npm version. For the fix, copy [`clay/claySaves.ts`](clay/claySaves.ts) into your game again.

### Fixed

- Syncing more than eight saves at once no longer reports `offline` to a player who is online. Clay runs eight requests at a time, and the extra ones now return `rate-limited`, so you know to try again.

### Added

- The guide lists two of Clay's own limits: eight requests at once, and 16 MiB for everything a game stores on a device.
- The guide explains why a game should keep its `gameId`.
- A 20 second demo video.

### Changed

- The demo game has easy, medium and hard rounds instead of two levels.
- The README has the npm install steps. The copy on npm still says the package isn't there yet.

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
