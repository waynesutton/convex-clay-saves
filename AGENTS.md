<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->

## This project

Read `THREADBEAR.md` first, then `README.md`. The original design is `BUILD-BRIEF.md`.

- `src/component/` is the Convex component, `clay/claySaves.ts` the game helper, `demo/` the Clay game.
- Run `npm run check` after backend changes. Run `npm run codegen` after changing the component's functions or schema.
- With `npm run dev` running on a local backend, run `npm run test:clay` after changing the helper or demo.
- Log every change a user would notice in `CHANGELOG.md`, then repeat it in the Changelog section of `docs/index.html`.
- Never store or log player tokens or link codes. Take the player from the bearer token, never the request body.
- Ask Wayne before publishing to npm, submitting to the component directory, deploying to production or running `clay publish`, which is public by default.
