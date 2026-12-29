# Clay project

Read `.clay/AGENTS.md` first. Clay rewrites it to match the installed version, so do not edit it.

- Build models, props and parts with `clay/modeling`, not Three.js geometry, hand-written vertices or Blender. Read `.clay/skills/clay-modeling/SKILL.md` before writing one. Load a model file only when the user provides it.
- Before adding or changing any UI, including a HUD, menu or label, read `.clay/skills/clay-ui/SKILL.md`.

Add notes for this project below.

- `src/cloud/claySaves.ts` is a copy. Edit `../clay/claySaves.ts`, then run `npm run helper:sync` from the repo root.
- `clay.json` and `src/cloud/config.ts` must name the same host. Change both with `npm run demo:host -- <url>`.
- The arena uses plain Three.js spheres and a box on purpose. Use `clay/modeling` for any real models.
- Clay 0.5.14 fails to compile async functions that capture React state setters. Keep async work in `src/ui/requests.ts`.
