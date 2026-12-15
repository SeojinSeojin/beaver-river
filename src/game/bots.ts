/** Strategies for balance checks and the in-game hint: random, never-switch, greedy, lookahead. */
import { Game, JUNCTIONS, NODES, REACH, BAYS, type Wood, type Log } from './rules';
import { SRng } from './rules';

export type Strategy = 'random' | 'never' | 'greedy' | 'lookahead';

/** Logs already past every junction, i.e. committed to a bay. */
function committed(g: Game): Log[][] {
  const out: Log[][] = BAYS.map(() => []);
  g.river.forEach((log, n) => { if (log && REACH[n].length === 1) out[REACH[n][0]].push(log); });
  return out;
}

/** How good it is to send a `wood` log to bay `b`, given the logs already headed there. */
export function bayValue(g: Game, b: number, wood: Wood, incoming: Log[][]): number {
  const bay = g.bays[b];
  const logs = [...bay.logs, ...incoming[b]];
  // committed logs of 3 same will clear on arrival: drop them from the projection
  for (const w of [0, 1, 2] as Wood[]) {
    const same = logs.filter((l) => l.wood === w);
    if (same.length >= 3) for (const l of same.slice(0, 3)) logs.splice(logs.indexOf(l), 1);
  }
  if (logs.length >= g.cfg.bayCap) return -1000;
  const c = logs.filter((l) => l.wood === wood).length;
  const kinds = new Set(logs.map((l) => l.wood)).size;
  let v: number;
  if (c === 2) v = 100;
  else if (c === 1) v = 60 - (kinds - 1) * 15;
  else if (logs.length === 0) v = 45;
  else v = 20 - kinds * 20 - logs.length * 8;
  if (logs.length === g.cfg.bayCap - 1 && c < 2) v -= 150; // would fill the bay with a mix
  return v - bay.haul * 6 - incoming[b].length * 4;
}

/** Greedy: each log sitting on a junction heads toward the best bay it can still reach. */
export function greedy(g: Game): number[] {
  const gates = g.gates.slice();
  const inc = committed(g);
  JUNCTIONS.forEach((node, j) => {
    const log = g.river[node];
    if (!log) return;
    const vals = NODES[node].next.map((t) => {
      const bays = t < 0 ? [-1 - t] : REACH[t];
      let v = Math.max(...bays.map((b) => bayValue(g, b, log.wood, inc)));
      if (t >= 0 && g.river[t]) v -= 3; // a little congestion
      return v;
    });
    gates[j] = vals[1] > vals[0] ? 1 : 0;
  });
  return gates;
}

/** Static evaluation for search. */
export function evaluate(g: Game): number {
  if (g.over) return g.score.total - 5000;
  let v = g.score.total;
  for (const bay of g.bays) {
    const kinds = new Set(bay.logs.map((l) => l.wood)).size;
    for (const w of [0, 1, 2]) { const c = bay.logs.filter((l) => l.wood === w).length; if (c === 2) v += 35; }
    v -= Math.max(0, kinds - 1) * 30;
    if (bay.logs.length >= g.cfg.bayCap) v -= 400;
    else if (bay.logs.length === g.cfg.bayCap - 1) v -= 60;
  }
  v -= g.buffer.length * 90;
  v -= g.blockedNow().length * 4;
  return v;
}

/**
 * Lookahead: try every gate setting now (2^3 = 8), then roll each out with greedy play for a
 * few turns. Clones are reseeded, so the bot only knows what the player sees (the 2-item preview).
 */
export function lookahead(g: Game, rollout = 6, samples = 2): number[] {
  let best = g.gates.slice(), bestV = -Infinity;
  for (const s of Game.allSettings()) {
    let total = 0;
    for (let k = 0; k < samples; k++) {
      const c = g.clone(0xbeef + k * 7919 + g.turn * 31);
      c.setGates(s);
      c.advance();
      for (let t = 0; t < rollout && !c.over; t++) { c.setGates(greedy(c)); c.advance(); }
      total += evaluate(c);
    }
    // prefer fewer flips on ties (calmer for the player)
    const flips = s.reduce((n, x, j) => n + (x !== g.gates[j] ? 1 : 0), 0);
    const v = total / samples - flips * 0.01;
    if (v > bestV) { bestV = v; best = s; }
  }
  return best;
}

export function choose(g: Game, strategy: Strategy, rng: SRng): number[] {
  switch (strategy) {
    case 'random': return g.gates.map((x) => (rng.float() < 0.5 ? x ^ 1 : x));
    case 'never': return g.gates.slice();
    case 'greedy': return greedy(g);
    case 'lookahead': return lookahead(g);
  }
}

export function playOut(seed: number, strategy: Strategy, cfg?: import('./rules').Config, maxTurns = 400) {
  const g = new Game(seed, cfg);
  const rng = new SRng(seed ^ 0x5eed);
  let flips = 0;
  while (!g.over && g.turn < maxTurns) {
    const s = choose(g, strategy, rng);
    flips += s.reduce((n, x, j) => n + (x !== g.gates[j] ? 1 : 0), 0);
    g.setGates(s);
    g.advance();
  }
  return { seed, strategy, score: g.score.total, clears: g.score.clears, combos: g.score.combos, delivered: g.score.delivered, turns: g.turn, reason: g.reason ?? 'cap', flips };
}
