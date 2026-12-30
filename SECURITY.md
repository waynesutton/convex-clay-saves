# Security

## Report a problem

Please [report it privately on GitHub](https://github.com/waynesutton/convex-clay-saves/security/advisories/new). Don't open a public issue for it.

Say which function or route it affects, and how to repeat it. Leave out real player tokens and link codes.

## Public by design

- Anyone can create a player. Players are anonymous, and limits apply to each connection.
- Player names and scores on a leaderboard are visible to other players.
- `earthGuard` in `example/convex/leaderboard.ts` needs no sign-in. It returns names and scores only.
- A modified game can post a false score, up to the maximum set for that board. For competitive boards, post scores from trusted server code.
- Whoever holds a linked device can use that player's saves.

## Never public

- Player tokens and link codes. Convex stores only their hashes.
- Player IDs, storage totals and the functions on `ClaySaves`. Only your own server code can reach them.
