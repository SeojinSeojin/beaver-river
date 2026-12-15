# STATUS: Beaver River (04, `beaver-river`)

**State: VERIFIED locally (release gate passed). See git log / remote for push status.**

## Release gate (2026-12-16, Node 22, macOS, Chromium via Playwright with `--use-angle=metal`)

| Check | Result | Evidence |
|---|---|---|
| `npm ci` | PASS, 0 vulnerabilities | lockfile committed |
| `npm test` | PASS: 25 tests (+1 opt-in balance report skipped) | `tests/rules.test.ts`, `tests/balance.test.ts` |
| `npm run build` | PASS (tsc + vite). JS bundle 695 kB / 181 kB gzip (three.js) | `dist/` (not committed) |
| `npm run smoke` | PASS: 30/30 checks (15 desktop 1280×800 mouse/keyboard + 15 mobile 390×844 touch), no console/page/request errors | `artifacts/smoke-report.json` (local), `docs/screenshots/*.png` |
| Screenshots inspected | Yes: every frame was opened and reviewed. Fixed bay labels (helper arg-order bug), oversized beaver, logs hidden by pen rails, teal foliage. | `docs/screenshots/` |

### Rule tests cover
Simultaneous moves; fork routing at every junction and gate; merge without overlap; a 40-seed no-overlap / no-teleport / log-conservation property test; downstream-first chains (both moving and blocked); clearing three of a kind with scoring and the haul closure; reopening after `haulTurns`; a mixed pen filling to capacity and then blocking its entry; the 4th log still able to clear; the combo bonus; the preview matching arrivals; buffer overflow ending the game; the buffer dropping onto a free inlet; exact jam detection; "not jammed when another gate setting frees a log"; 3,000 random states checked against a brute-force jam oracle; no input after game over; same-seed determinism; seeds that differ; clone independence; and the bots (greedy/lookahead > random/never over 12 seeds; see `docs/BALANCE.md`).

### Smoke route (real inputs)
1. Intro card, then Play.
2. Click or tap each junction on the canvas: each gate flips. Tapping grass does nothing.
3. Space (desktop) or the Advance button (touch) moves the river.
4. It follows the lookahead suggestion by tapping gates until 3 clears (score 350 at turn 18, seed 4242).
5. View mesh count equals the logs in the rules.
6. It stops steering, which ends the game by overflow at turn 28.
7. The result card score equals the hook score. Best is saved to localStorage.
8. Same river retry, help card, restart.

## Design deviations / decisions
- **Haul closure (added rule):** after a clear, that pen closes for 6 turns while its beaver hauls the logs to the dam. Without it, three pens can absorb ≤1 log per turn forever, and the lookahead bot played indefinitely. It is shown in-game with a closed mouth gate and a "Hauling · N" label, and explained in the rules card.
- Calm water (no log) can appear in the preview. It starts at a 40% chance and ramps to 0% over 40 draws, and never comes twice in a row.
- When two logs merge into the middle channel on the same turn, the left one (lower node id) goes first. This is deterministic and covered by a test.
- The beaver GLB (Poly by Google, CC-BY 3.0) is kept. It reads clearly as a beaver side-on, so the procedural chibi fallback in `src/game/art.ts` is only used if loading fails.

## Known issues / unverified
- Human fun, difficulty curve and real session length are **unverified** (no human playtest). Bots last 48–94 turns. The 2–4 minute estimate is a guess.
- Lookahead beats greedy only modestly (+17% score). Both clearly beat random/never.
- Bundle > 500 kB because of three.js (no code splitting). It loads fine locally. Real phone GPU performance is not measured (touch emulation only).
- The board is portrait-shaped, so desktop has wide empty side margins.
- The GitHub Pages workflow is present but manual-only and not enabled.

## Next steps (if resumed)
- Human playtest: check whether the 6-turn haul feels fair or punishing, and tune `haulTurns`/`gapStart` in `DEFAULT_CONFIG`.
- Optional: undo for the gate toggles only, and a daily seed.

## v2 (after playtest)
- A full mixed pen is tidied out (no points, closed 12 turns) instead of blocking forever. Labels show `n/4`, `1 space left`, `Hauling · n` and `Tidying · n`.
- Easier: the inlet holds 3 waiting logs. The balance check still passes (see docs/BALANCE.md).
