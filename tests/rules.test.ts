import { describe, it, expect } from 'vitest';
import { Game, NODES, BAYS, JUNCTIONS, INLET, ORDER, DIST, DEFAULT_CONFIG, SRng, type Log, type Wood, type Config } from '../src/game/rules';

const NO_GAPS: Config = { ...DEFAULT_CONFIG, gapStart: 0, gapEnd: 0 };

/** An empty river with calm water previewed, so a single advance only moves what we place. */
function blank(cfg: Config = DEFAULT_CONFIG): Game {
  const g = new Game(1, cfg);
  g.river = NODES.map(() => null);
  g.buffer = [];
  g.preview = [null, null];
  return g;
}
let uid = 1000;
const log = (wood: Wood): Log => ({ id: uid++, wood });
const put = (g: Game, node: number, wood: Wood = 0) => { const l = log(wood); g.river[node] = l; return l; };
const where = (g: Game, l: Log) => g.river.indexOf(l);
const fillBay = (g: Game, b: number, woods: Wood[]) => { g.bays[b].logs = woods.map(log); };

describe('graph', () => {
  it('every edge goes strictly downstream, so downstream-first order is well defined', () => {
    for (const n of NODES) for (const t of n.next) if (t >= 0) expect(DIST[t]).toBeLessThan(DIST[n.id]);
    // ORDER visits each node after all of its successors
    const pos = new Map(ORDER.map((n, i) => [n, i]));
    for (const n of NODES) for (const t of n.next) if (t >= 0) expect(pos.get(t)!).toBeLessThan(pos.get(n.id)!);
  });
  it('has one inlet, three junctions and three bays, each bay reachable from the inlet', () => {
    expect(JUNCTIONS.length).toBe(3);
    expect(BAYS.length).toBe(3);
    const preds = NODES.map((n) => NODES.filter((m) => m.next.includes(n.id)).length);
    expect(preds.filter((p) => p === 0)).toEqual([0]);
    expect(preds[INLET]).toBe(0);
  });
});

describe('movement', () => {
  it('all logs move one node simultaneously', () => {
    const g = blank();
    const a = put(g, 0), b = put(g, 1), c = put(g, 3), d = put(g, 4);
    g.advance();
    expect([where(g, a), where(g, b), where(g, c), where(g, d)]).toEqual([1, 2, 5, 6]);
  });

  it('routes logs at junctions by gate (0 = left branch, 1 = right branch)', () => {
    const cases: [number, number, number, number][] = [
      // junction index, gate, from node, expected node
      [0, 0, 2, 3], [0, 1, 2, 4],
      [1, 0, 5, 7], [1, 1, 5, 9],
      [2, 0, 6, 10], [2, 1, 6, 8],
    ];
    for (const [j, gate, from, to] of cases) {
      const g = blank();
      const l = put(g, from);
      g.gates[j] = gate;
      g.advance();
      expect(where(g, l), `J${j + 1} gate ${gate}`).toBe(to);
    }
  });

  it('toggle flips one gate and only that gate', () => {
    const g = blank();
    g.toggle(1);
    expect(g.gates).toEqual([0, 1, 0]);
    g.toggle(1);
    expect(g.gates).toEqual([0, 0, 0]);
  });

  it('a chain follows its leader downstream-first in one turn', () => {
    const g = blank();
    const chain = [13, 9, 5, 3].map((n) => put(g, n));
    g.gates = [0, 1, 0];
    put(g, 14);
    g.advance();
    // 14 enters bay 1, 13 → 14, 9 → 13, 5 → 9 (gate 1), 3 → 5
    expect(chain.map((l) => where(g, l))).toEqual([14, 13, 9, 5]);
    expect(g.bays[1].logs.length).toBe(1);
  });

  it('a log behind a blocked log stays put, and the whole chain stays', () => {
    const g = blank();
    fillBay(g, 0, [0, 0, 1, 1]);
    const chain = [11, 7, 5].map((n) => put(g, n));
    g.advance();
    expect(chain.map((l) => where(g, l))).toEqual([11, 7, 5]);
  });

  it('two logs merging into one node never overlap: the lower id node wins, the other waits', () => {
    const g = blank();
    const a = put(g, 9), b = put(g, 10);
    const ev = g.advance();
    expect(where(g, a)).toBe(13);
    expect(where(g, b)).toBe(10);
    expect(ev.some((e) => e.kind === 'blocked' && e.log === b)).toBe(true);
  });

  it('property: random play never overlaps, never teleports and conserves logs', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = new Game(seed);
      const rng = new SRng(seed * 77);
      while (!g.over && g.turn < 150) {
        g.setGates(g.gates.map(() => rng.int(2)));
        const before = new Map<number, number>();
        g.river.forEach((l, n) => l && before.set(l.id, n));
        const countBefore = g.allLogs().length;
        const ev = g.advance();
        const ids = g.allLogs().map((l) => l.id);
        expect(new Set(ids).size).toBe(ids.length);
        g.river.forEach((l, n) => {
          if (!l || !before.has(l.id)) return;
          const from = before.get(l.id)!;
          expect(from === n || NODES[from].next.includes(n), `log ${l.id} ${from}→${n}`).toBe(true);
        });
        const arrived = ev.filter((e) => e.kind === 'arrive' && e.log).length;
        const cleared = ev.reduce((s, e) => s + (e.kind === 'clear' || e.kind === 'tidy' ? e.logs.length : 0), 0);
        expect(g.allLogs().length).toBe(countBefore + arrived - cleared);
        for (const b of g.bays) expect(b.logs.length).toBeLessThanOrEqual(g.cfg.bayCap);
      }
    }
  });
});

describe('bays', () => {
  it('three of a kind clear, score 100 + delivery, and close the bay while the beaver hauls', () => {
    const g = blank();
    fillBay(g, 0, [2, 2, 1]);
    put(g, 11, 2);
    const ev = g.advance();
    const clear = ev.find((e) => e.kind === 'clear');
    expect(clear && clear.kind === 'clear' && clear.wood).toBe(2);
    expect(g.bays[0].logs.map((l) => l.wood)).toEqual([1]);
    expect(g.score).toMatchObject({ clears: 1, delivered: 1, total: 105 });
    expect(g.bays[0].haul).toBe(DEFAULT_CONFIG.haulTurns);
    expect(g.bayOpen(0)).toBe(false);
  });

  it('a hauling bay blocks its entry for haulTurns turns, then reopens', () => {
    const g = blank();
    fillBay(g, 0, [2, 2]);
    put(g, 11, 2);
    g.advance();
    const waiting = put(g, 11, 0);
    for (let t = 0; t < DEFAULT_CONFIG.haulTurns; t++) { g.preview = [null, null]; g.advance(); expect(where(g, waiting)).toBe(11); }
    expect(g.bayOpen(0)).toBe(true);
    g.preview = [null, null];
    g.advance();
    expect(where(g, waiting)).toBe(-1);
    expect(g.bays[0].logs).toContain(waiting);
  });

  it('a mixed bay that fills up is tidied out (no points) and closes, blocking its entry for a while', () => {
    const g = blank();
    fillBay(g, 1, [0, 0, 1]);
    put(g, 14, 1);
    const scoreBefore = g.score.total;
    const ev = g.advance();
    const tidy = ev.find((e) => e.kind === 'tidy');
    expect(tidy && tidy.kind === 'tidy' && tidy.logs.map((l) => l.wood)).toEqual([0, 0, 1, 1]);
    expect(g.bays[1].logs.length).toBe(0);
    expect(g.score.clears).toBe(0);
    expect(g.score.total).toBe(scoreBefore + g.cfg.deliverPts); // only the delivery counts
    expect(g.bays[1].haul).toBe(g.cfg.tidyTurns);
    expect(g.bays[1].tidy).toBe(true);
    expect(g.bayOpen(1)).toBe(false);
    const stuck = put(g, 14, 0);
    g.advance();
    expect(where(g, stuck)).toBe(14); // closed pen blocks its channel
    for (let i = 0; i < g.cfg.tidyTurns; i++) { if (g.bayOpen(1)) break; g.advance(); }
    expect(g.bayOpen(1) || g.over).toBe(true);
  });

  it('the fourth log can still clear a bay holding three (cap is checked before arrival)', () => {
    const g = blank();
    fillBay(g, 2, [0, 0, 1]);
    put(g, 12, 0);
    g.advance();
    expect(g.score.clears).toBe(1);
    expect(g.bays[2].logs.map((l) => l.wood)).toEqual([1]);
  });

  it('two bays clearing on the same turn earn a combo bonus', () => {
    const g = blank();
    fillBay(g, 0, [0, 0]);
    fillBay(g, 2, [1, 1]);
    put(g, 11, 0); put(g, 12, 1);
    const ev = g.advance();
    expect(ev.filter((e) => e.kind === 'clear').length).toBe(2);
    expect(ev.find((e) => e.kind === 'combo')).toMatchObject({ points: DEFAULT_CONFIG.comboPts });
    expect(g.score.total).toBe(2 * 100 + 2 * 5 + DEFAULT_CONFIG.comboPts);
    expect(g.score.combos).toBe(1);
  });
});

describe('inlet and end conditions', () => {
  it('previews two items; the next arrival is exactly the first preview', () => {
    const g = new Game(42, NO_GAPS);
    expect(g.preview.length).toBe(2);
    for (let t = 0; t < 30 && !g.over; t++) {
      const expected = g.preview[0];
      const ev = g.advance();
      const arr = ev.find((e) => e.kind === 'arrive');
      expect(arr && arr.kind === 'arrive' && arr.log?.wood).toBe(expected);
      expect(g.preview.length).toBe(2);
      g.setGates(g.gates.map((x) => x ^ 1));
    }
  });

  it('a blocked inlet fills the buffer; exceeding bufferCap ends the game by overflow', () => {
    const g = blank(NO_GAPS);
    for (let n = 0; n < NODES.length; n++) put(g, n, (n % 3) as Wood);
    for (const b of [0, 2]) fillBay(g, b, [0, 0, 1, 1]);
    g.bays[1].haul = 99; // a closed (hauling) bay is temporary, so this is not a deadlock
    g.preview = [0, 1];
    for (let t = 1; t <= g.cfg.bufferCap; t++) {
      g.advance();
      expect(g.over).toBe(false);
      expect(g.buffer.length).toBe(t);
    }
    const ev = g.advance();
    expect(g.over).toBe(true);
    expect(g.reason).toBe('overflow');
    expect(ev.at(-1)).toMatchObject({ kind: 'over', reason: 'overflow' });
  });

  it('a waiting buffer log drops onto the inlet as soon as it is free', () => {
    const g = blank(NO_GAPS);
    put(g, INLET, 0);
    g.buffer = [log(1)];
    g.preview = [null, null];
    g.advance();
    expect(g.river[INLET]?.wood).toBe(1);
    expect(g.buffer.length).toBe(0);
  });

  it('exact deadlock: river packed and every bay full of mixed logs ends the game', () => {
    const g = blank();
    for (let n = 0; n < NODES.length; n++) put(g, n, (n % 3) as Wood);
    for (const b of [0, 1, 2]) fillBay(g, b, [0, 0, 1, 1]);
    expect(g.isJammed()).toBe(true);
    g.advance();
    expect(g.over).toBe(true);
    expect(g.reason).toBe('jam');
  });

  it('not a deadlock when some other gate setting would free a log, even if the current one does not', () => {
    const g = blank();
    for (let n = 0; n < NODES.length; n++) if (n !== 9) put(g, n, (n % 3) as Wood);
    for (const b of [0, 1, 2]) fillBay(g, b, [0, 0, 1, 1]);
    g.gates = [0, 0, 0]; // J2 points at the packed outer channel
    expect(g.anyMoves(g.gates)).toBe(false);
    expect(g.isJammed()).toBe(false);
    g.gates = [0, 1, 0];
    expect(g.anyMoves(g.gates)).toBe(true);
  });

  it('exhaustive: isJammed agrees with a brute-force oracle on many random states', () => {
    const rng = new SRng(9);
    let jams = 0;
    for (let k = 0; k < 3000; k++) {
      const g = blank();
      const density = 0.55 + rng.float() * 0.45;
      for (let n = 0; n < NODES.length; n++) if (rng.float() < density) put(g, n, rng.int(3) as Wood);
      for (const b of [0, 1, 2]) {
        const r = rng.float();
        if (r < 0.7) fillBay(g, b, [0, 0, 1, 1]);
        else if (r < 0.85) fillBay(g, b, [2, 1]);
        if (rng.float() < 0.05) g.bays[b].haul = 2;
      }
      // oracle: some setting has a log whose immediate target is empty or an open bay
      const oracle = g.river[INLET] !== null && g.bays.every((b) => b.haul === 0) && !Game.allSettings().some((s) =>
        g.river.some((l, n) => {
          if (!l) return false;
          const t = g.target(n, s);
          return t < 0 ? g.bayOpen(-1 - t) : g.river[t] === null;
        }));
      expect(g.isJammed()).toBe(oracle);
      if (oracle) jams++;
    }
    expect(jams).toBeGreaterThan(50); // the sample really exercises both outcomes
  });

  it('no moves are accepted after game over', () => {
    const g = blank();
    for (let n = 0; n < NODES.length; n++) put(g, n, (n % 3) as Wood);
    for (const b of [0, 1, 2]) fillBay(g, b, [0, 0, 1, 1]);
    g.advance();
    const snap = JSON.stringify(g.river);
    expect(g.advance()).toEqual([]);
    g.toggle(0);
    expect(g.gates).toEqual([0, 0, 0]);
    expect(JSON.stringify(g.river)).toBe(snap);
  });
});

describe('determinism', () => {
  const run = (seed: number) => {
    const g = new Game(seed);
    const rng = new SRng(5);
    const log: string[] = [];
    while (!g.over && g.turn < 120) { g.setGates(g.gates.map(() => rng.int(2))); log.push(JSON.stringify(g.advance())); }
    return { log, score: g.score.total, turns: g.turn };
  };
  it('same seed and same inputs give identical games', () => {
    expect(run(1234)).toEqual(run(1234));
  });
  it('different seeds give different wood sequences', () => {
    const woods = (s: number) => { const g = new Game(s, NO_GAPS); const out: (Wood | null)[] = []; for (let i = 0; i < 12; i++) { out.push(g.preview[0]); g.advance(); if (g.over) break; } return out.join(); };
    expect(woods(1)).not.toBe(woods(2));
  });
  it('clone() is independent of the original', () => {
    const g = new Game(7);
    const c = g.clone();
    c.toggle(0); c.advance();
    expect(g.turn).toBe(0);
    expect(g.gates).toEqual([0, 0, 0]);
  });
});
