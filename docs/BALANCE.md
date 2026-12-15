# Balance check: Beaver River

Run it yourself:

```bash
npx vitest run tests/balance.test.ts                                              # assertion only
BALANCE=1 npx vitest run tests/balance.test.ts --disableConsoleIntercept          # full report
BALANCE=1 VARIANTS='{"haulTurns":5};{"haulTurns":7}' npx vitest run tests/balance.test.ts --disableConsoleIntercept
```

## Strategies (`src/game/bots.ts`)

| Bot | What it does |
|---|---|
| `random` | Each turn it flips each gate with 50% probability. |
| `never` | Never touches a gate (every log goes to the left pen). |
| `greedy` | For each log sitting on a junction, it picks the branch whose reachable pen is best for that wood: a pen with two matching logs, then one, then an empty pen. It avoids filling a pen with a mix and avoids hauling pens. |
| `lookahead` | Tries all 8 gate settings, advances once, then rolls each out 6 turns with greedy. It uses 2 reseeded samples, so it only knows what the player sees (the 2-item preview). The smoke test uses it to pick which gates to tap. |

Seeds 101–112 (12 seeds), max 400 turns.

## v2 after playtest feedback (current)

Playtest: "full" was confusing, and the game was hard. A mixed pen that filled up used to block its channel for the rest of the game. Now the beaver tidies it out: no points, and the pen is closed for `tidyTurns`. The inlet holds 3 waiting logs instead of 2.

`bayCap 4, bufferCap 3, haulTurns 6, tidyTurns 12, gapStart 0.4 → gapEnd 0`

| Bot | Mean score | Mean clears | Turns mean [min / median / max] | End reason |
|---|---:|---:|---|---|
| random | 233 | 1.0 | 44.8 [34 / 47 / 55] | 12 overflow |
| never | 20 | 0.0 | 16.0 [14 / 16 / 18] | 12 overflow |
| greedy | 2143 | 16.4 | 73.8 [53 / 77 / 95] | 12 overflow |
| lookahead | 2547 | 16.5 | 85.5 [62 / 93 / 108] | 12 overflow |

A cheap tidy (4 turns closed, a larger inlet) made the game endless for bots, so the tidy closure is deliberately long.

## v1 config (before playtest)

`bayCap 4, bufferCap 2, haulTurns 6, gapStart 0.4 → gapEnd 0 over 40 draws, clear 100, delivery 5, combo 150`

| Bot | Mean score | Mean clears | Mean combos | Turns mean [min / median / max] | End reason |
|---|---:|---:|---:|---|---|
| random | 102.5 | 0.4 | 0 | 30.9 [25 / 30 / 38] | 7 overflow, 5 jam |
| never | 20.0 | 0.0 | 0 | 14.9 [13 / 15 / 17] | 12 overflow |
| greedy | 1829.6 | 14.2 | 1.17 | 65.6 [48 / 67 / 90] | 12 overflow |
| lookahead | 2145.8 | 14.4 | 2.83 | 71.6 [49 / 74 / 94] | 11 overflow, 1 jam |

Per-seed scores:
- greedy: 101:750 102:1275 103:2040 104:1890 105:2675 106:1620 107:1570 108:1785 109:1430 110:3105 111:2110 112:1705
- lookahead: 101:1510 102:1130 103:3095 104:2585 105:1530 106:2735 107:1575 108:3010 109:2435 110:2350 111:1955 112:1840
- random: 101:60 102:60 103:60 104:60 105:60 106:160 107:270 108:45 109:60 110:55 111:280 112:60

`tests/balance.test.ts` enforces this on every `npm test`. Greedy and lookahead must score more than 4× random and never-switch, with at least 5 more clears and longer games. Greedy must beat random on every seed. Decent play must last more than 40 turns, lookahead must average under 120 turns, and no deliberate run may hit the 400-turn cap.

## Variants tried

| Variant | greedy turns (median) | lookahead turns (median) | Notes |
|---|---|---|---|
| v0: haulTurns 3, gapEnd 0.1, ramp 50 | 176 | 400 (10/12 hit the cap) | Too easy: a skilled router could play forever. |
| haulTurns 5 | 91 | 96 | Long sessions (~100 turns). |
| **haulTurns 6 (shipped)** | **67** | **74** | In the 40–80 turn target. |
| haulTurns 7 | 58 | 58 | Lookahead no longer beats greedy. |

Why there is pressure: inflow ramps to one log per turn. Each pen can take at most 3 logs per (3 + haulTurns) turns. With 3 pens and haulTurns 6 that is ≤ 1 log per turn in the best case, so throughput only just keeps up. Every mixed log parked in a pen, and every turn a pen is full or hauling, adds a backlog until the 2-slot inlet buffer spills. The game therefore always ends, and routing quality decides how long it lasts.

## Limitations

- Lookahead vs greedy is noisy: +17% score, about the same clears, more combos. Both clearly beat random and never-switch, which is the requirement. We did not tune further.
- Bots are not people. Bot turn counts say nothing about real minutes or fun. At roughly 2–3 s per human turn, 40–80 turns would be about 2–4 minutes. This is unverified.
- Random ends mostly by overflow or jam within ~30 turns, which suggests that careless play fails fast. Whether early losses feel fair to a new player has not been playtested.
