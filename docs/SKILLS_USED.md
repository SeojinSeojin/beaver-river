# Skills used

The skills were copied unmodified from upstream into the batch-level project folder `~/game-batch/.claude/skills/` (project-local, not global). They are pinned to these upstream commits:

- gamedev-skills/awesome-gamedev-agent-skills `b673603`
- majidmanzarpour/threejs-game-skills `def2d5b`
- MengTo/Skills `f83641b`
- Donchitos/Claude-Code-Game-Studios `abc0de7`

No third-party install scripts or hooks were run. The `balance-check` skill's yaml-helper hook was not executed. We followed its method by hand.

| Skill | Source (commit) | Used for | Evidence |
|---|---|---|---|
| `puzzle` | gamedev-skills/awesome-gamedev-agent-skills (b673603) | The board is plain data with a pure `advance() → TurnEvent[]` (move, enter, blocked, clear, combo, reopen, arrive, release, over). The view only animates events, and input is locked while it plays. The skill's "soft-lock with no moves → deadlock check" became the exhaustive jam check over all 2³ gate settings, tested against a brute-force oracle on 3,000 random states. A deterministic `clone()` drives search. | `src/game/rules.ts`, `tests/rules.test.ts` |
| `balance-check` | Donchitos/Claude-Code-Game-Studios (abc0de7) | We checked for degenerate strategies with four bots across 12 seeds. The first config let lookahead play forever (10/12 runs hit the 400-turn cap). We traced this to throughput exceeding inflow and fixed it with a longer haul (6 turns) and calm water ramping to zero. | `docs/BALANCE.md`, `tests/balance.test.ts` |
| `game-feel` | gamedev-skills/awesome-gamedev-agent-skills (b673603) | One cue per real state change, with the strongest reserved for the biggest events. Small: gate swing and tap tick. Medium: logs glide with ease-in-out, nudge forward when blocked, and hop into pens. Large: a clear sends logs arcing to the dam with a star burst, the beaver hops and spins, a dam piece pops in with out-back easing, and a "+100" pop shows. A combo adds a toast and fanfare. Reduced motion keeps every outcome readable (instant moves, no bob or ripples). | `src/main.ts` `animate()`, render loop |
| `web-game-playtest` | gamedev-skills/awesome-gamedev-agent-skills (b673603) | Before → input → after checks driven by real pointer and touch input at hook-provided screen points. Page errors, console errors and failed requests fail the run. Every screenshot was inspected, which found and fixed: misplaced pen labels (a helper's argument-order bug), giant beavers (GLB scaled by height instead of length), logs hidden behind pen rails, and mint foliage. | `scripts/play.mjs`, `scripts/smoke.mjs`, `docs/screenshots/` |
| `test-playable-web-games` | MengTo/Skills (f83641b) | Deterministic fixture (seed 4242) and a read-only `?test` hook (`state`, `junctionScreen`, `suggest`). The journey covers launch, gates, advance, scoring, game over, the result card against the hook, the local best, same-seed retry, help and restart. It runs on desktop and touch-phone viewports. | `scripts/play.mjs`, `artifacts/smoke-report.json` (local) |
| `build-mobile-threejs-games` | MengTo/Skills (f83641b) | Portrait framing tightens the camera focus to the playfield width. The bottom dock (Next / Waiting / Advance) respects safe areas. Junction tap radius is about 1 world unit (≈37 CSS px on a 390 px phone). Keyboard badges and key hints are hidden on touch devices. | `docs/screenshots/mobile-*.png`, `src/game/game.css` |
| `build-game-audio-feedback` | MengTo/Skills (f83641b) | Distinct synthesized cues for gate switch, river move, pen arrival, clear, combo, pen reopening, inlet warning and game over/new best. Audio unlocks on the first gesture, and mute is persistent. Visual equivalents exist for every meaningful cue (toasts, labels, red rings, Waiting warning). | `src/main.ts`, `src/engine/audio.ts` |

Reviewed but not applied here: `threejs-gltf-loading`. The starter's `modelInstance` already normalises GLBs, and we only had to switch the beaver to scale by its longest axis.
