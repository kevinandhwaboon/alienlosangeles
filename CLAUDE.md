# SALTLINE

A browser squad shooter. `DESIGN.md` is the source of truth: "must" is a requirement, everything else is a strong default. Build in milestone order (section 13) and do not start a milestone until the previous one meets its "done when" list.

## Commands

- `npm run dev`: dev server. Open `/alienlosangeles/`, `/alienlosangeles/camp-pendleton/`, `/alienlosangeles/high-tide/`, `/alienlosangeles/last-stop/`, `/alienlosangeles/extra-innings/`, `/alienlosangeles/survival/` and `/alienlosangeles/sandbox/`
- `npm test`: rule tests (Vitest, no browser)
- `npm run e2e`: builds, then opens every page in Chromium (Playwright)
- `npm run build`: type check and production build into `dist/`
- `python art/humvee.py`: rebuilds the Humvee model (needs `pip install bpy pillow`, about a minute). Change the script, not the `.glb`
- `python art/huey.py`: rebuilds the helicopter the same way
- `python art/gunshots.py <library>`: rebuilds the gun sounds from public recordings. The script says how to fetch them. Change the script, not the `.ogg` files

A push to `main` runs all of it and deploys to GitHub Pages.

## Originality rule

The repo and site are public. Everything committed must be original.

- No titles, characters, dialogue, scenes, footage, stills, audio, or creature and weapon designs from any film or other game.
- No reference photos, even in unused folders.
- No Marine Corps emblem, seal or official logos. The camo is our own generated digital pattern.
- Record the source and license of every third-party asset in `CREDITS.md`.

## Code rules

- `src/sim/` and `src/ai/` must run without a browser. They never import from `render/`, `ui/`, `debug/` or Three.js.
- The simulation runs at a fixed 60 steps per second. Visuals interpolate between steps.
- All randomness in the simulation goes through the seeded generator (`world.rng`).
- No tuning numbers in code. They live in `src/data/`.
- Reuse bullets, effects and bodies from pools.
- The sandbox is only a level plus a debug panel. Never fork combat, AI or unit logic for it.

## Conventions

- Metres, seconds, radians. Data files use degrees where the name ends in `Deg`.
- The ground plane is x (east) and z (south). The camera sits to the south and never rotates.
- A yaw of 0 faces +z and `forward = (sin yaw, cos yaw)`. A unit's right-hand side is then -x.
- `reference/` holds the two model studies. It is never deployed.
