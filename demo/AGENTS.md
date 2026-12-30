# Clay project

Read `.clay/AGENTS.md` first. Clay rewrites it to match the installed version, so do not edit it.

- Build models, props and parts with `clay/modeling`, not Three.js geometry, hand-written vertices or Blender. Read `.clay/skills/clay-modeling/SKILL.md` before writing one. Load a model file only when the user provides it.
- Before adding or changing any UI, including a HUD, menu or label, read `.clay/skills/clay-ui/SKILL.md`.

Add notes for this project below.

- `src/cloud/claySaves.ts` is a copy. Edit `../clay/claySaves.ts`, then run `npm run helper:sync` from the repo root.
- `clay.json` and `src/cloud/config.ts` must name the same host. Change both with `npm run demo:host -- <url>`.
- The game is 2D pixel art, drawn from rows of text in `src/game/sprites.ts`. Sounds are generated in `src/game/sounds.ts`, so there are no asset files.
- Clay 0.5.14 fails to compile async functions that capture React state setters. Keep async work in `src/ui/requests.ts`.
- If `clay check` reports duplicate `MouseEvent` or `ReactElement` errors from an `@types/react` outside this folder, a parent folder has its own `node_modules`. Clay 0.6.1 picks those types up. Add `node_modules/@types/react/` here with a `package.json` (`"types": "index.d.ts"`) and an `index.d.ts` containing `export {};`.
