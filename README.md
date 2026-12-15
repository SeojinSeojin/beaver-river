# Beaver River

<!-- play -->
**▶ Play in your browser: [https://seojinseojin.github.io/beaver-river/](https://seojinseojin.github.io/beaver-river/)** (desktop or phone)

<p>
  <img src="docs/screenshots/desktop-05-midgame.png" alt="Desktop gameplay" width="620">
  <img src="docs/screenshots/mobile-03-gates-switched.png" alt="Phone gameplay" width="200">
</p>


Route floating logs through a tiny river into matching beaver pens. This is a cozy, turn-based routing puzzle for the browser (Vite + TypeScript + Three.js).

![Beaver River mid-game](docs/screenshots/desktop-04-first-clear.png)

## Rules

Tap the wooden sluice gates to steer the logs, then press **Advance**. Three logs of the same wood in a pen clear it.

- The river is a fixed graph: one inlet, three switchable Y-junctions (flow arrows and swinging gates) and three pens at the bottom.
- On each **Advance**, every log moves one step downstream at the same time. Logs furthest downstream move first, so a chain of logs moves together. Two logs never share a spot, and a log whose next spot stays taken waits (a red ring shows this before you advance).
- Three woods with distinct colours **and** markings: **birch** (white, dark dashes), **oak** (brown, long grooves and knots), **cherry** (red, pale rings).
- Pens hold 4 logs. Three of one wood clear at once for 100 points, and that pen's beaver hops and adds a piece to its little dam. The beaver then hauls the logs away for 6 turns, and that pen is closed. A pen full of mixed logs blocks its channel for good.
- Two pens clearing on the same turn earn a +150 combo.
- The **Next** panel previews the next two arrivals (a wave icon means calm water). New logs wait at the inlet (up to 2). A third waiting log spills, and the game ends. The game also ends on an exact **log jam**: no gate setting at all can move any log.
- Score = clears × 100 + combo bonus + logs delivered × 5. Your best score is stored locally.

## Controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Switch a gate | Tap/click the junction (the ring) | `1` `2` `3` |
| Advance | **Advance** button | `Space` |
| Restart (new river) | ⟲ button | `R` |
| Rules | ? button | `H` |

Sound and reduced-motion toggles are in the top bar and are remembered. `?seed=1234` plays a specific river. The result card shows the seed, and **Same river** replays it.

## Run, build, test

Requires Node ≥ 20.19 (developed on Node 22).

```bash
npm ci
npm run dev        # http://127.0.0.1:5304
npm test           # vitest: rules + bot balance assertion
npm run build      # typecheck + static build to dist/
npm run smoke      # serves dist/ on :4304 and plays it in Chromium (desktop + 390×844 touch)
```

The smoke test (`scripts/smoke.mjs` + `scripts/play.mjs`) uses real clicks and taps on the canvas junctions and the Advance button. It reaches clears, plays to a game over, checks the result card and local best, then retries, opens help and restarts. Screenshots go to `docs/screenshots/`, and a JSON report goes to `artifacts/smoke-report.json`.

## Deploy

`dist/` is a static site with relative paths (`base: './'`), so any static host works. `.github/workflows/deploy.yml` deploys to GitHub Pages, but only when triggered by hand. It is not enabled: turn Pages on in the repository settings first, then run the workflow.

## Project layout

- `src/game/rules.ts`: the pure, deterministic rules (no DOM or Three.js). It contains the river graph, the downstream-first move resolution, the pens, the inlet buffer and the exhaustive jam check.
- `src/game/bots.ts`: random, never-switch, greedy and lookahead strategies. `docs/BALANCE.md` has the numbers.
- `src/game/art.ts`: procedural logs with canvas bark textures, SVG wood icons and a fallback beaver.
- `src/main.ts`: the Three.js diorama, animation from rule events, input, HUD and the `?test` hook.
- `src/engine/`: the batch's shared starter (stage, HUD shell, tweens, particles, Web Audio).

## Credits

- **Beaver model:** "Beaver" by **Poly by Google**, licensed **CC-BY 3.0**, via Poly Pizza: https://poly.pizza/m/fwtA7VLrXPr
- Nature props: Kenney Nature Kit (CC0), https://kenney.nl
- Font: Fredoka (SIL OFL 1.1)

See `ASSET_CREDITS.md` for details.

## License

Code: MIT (see `LICENSE`). Third-party assets keep their own licenses (see `ASSET_CREDITS.md`).
