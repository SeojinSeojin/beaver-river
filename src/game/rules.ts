/**
 * Beaver River rules: pure, deterministic, no THREE/DOM.
 *
 * A fixed authored river graph (a DAG) carries logs one node per turn toward three bays.
 * Each turn the player may flip any junction gate (free), then Advance:
 *   1. every log on the river tries to move one node downstream, resolved downstream-first
 *      (nodes sorted by distance to the bays, ties by id), so a chain of logs moves together,
 *      two logs never share a node and a log behind a stuck log stays put (blocked);
 *   2. a log entering a bay takes a slot; three of one wood in a bay clear (+points), and the
 *      bay's beaver hauls them off to its dam, closing that bay for `haulTurns` turns;
 *   3. the inlet: the next item from the preview arrives (a log, or calm water), joins the
 *      inlet buffer, and the front of the buffer drops onto the first river node if it is free;
 *      a buffer larger than `bufferCap` overflows → game over;
 *   4. if no gate setting at all lets anything move (checked exhaustively over all 2^J
 *      settings), no bay is being hauled and the inlet node is occupied → jammed → game over.
 */

export type Wood = 0 | 1 | 2;
export const WOODS: readonly Wood[] = [0, 1, 2];
export const WOOD_NAMES = ['Birch', 'Oak', 'Cherry'] as const;

export interface Log { id: number; wood: Wood }

/** Successor encoding: >= 0 is a node id, < 0 is bay (-1 - target). */
export interface NodeDef { id: number; name: string; x: number; z: number; next: number[]; junction: number }
export interface BayDef { id: number; x: number; z: number; entry: number }

const bay = (b: number) => -1 - b;

/** The authored river. x is left/right, z grows downstream (toward the bays at the bottom). */
export const NODES: NodeDef[] = [
  { id: 0, name: 'inlet', x: 0, z: -4.6, next: [1], junction: -1 },
  { id: 1, name: 'trunk', x: 0, z: -3.4, next: [2], junction: -1 },
  { id: 2, name: 'J1', x: 0, z: -2.2, next: [3, 4], junction: 0 },
  { id: 3, name: 'left-run', x: -1.45, z: -1.45, next: [5], junction: -1 },
  { id: 4, name: 'right-run', x: 1.45, z: -1.45, next: [6], junction: -1 },
  { id: 5, name: 'J2', x: -2.55, z: -0.45, next: [7, 9], junction: 1 },
  { id: 6, name: 'J3', x: 2.55, z: -0.45, next: [10, 8], junction: 2 },
  { id: 7, name: 'left-1', x: -3.05, z: 0.8, next: [11], junction: -1 },
  { id: 8, name: 'right-1', x: 3.05, z: 0.8, next: [12], junction: -1 },
  { id: 9, name: 'mid-left', x: -1.3, z: 0.45, next: [13], junction: -1 },
  { id: 10, name: 'mid-right', x: 1.3, z: 0.45, next: [13], junction: -1 },
  { id: 11, name: 'left-2', x: -3.05, z: 2.0, next: [bay(0)], junction: -1 },
  { id: 12, name: 'right-2', x: 3.05, z: 2.0, next: [bay(2)], junction: -1 },
  { id: 13, name: 'mid-1', x: 0, z: 1.25, next: [14], junction: -1 },
  { id: 14, name: 'mid-2', x: 0, z: 2.25, next: [bay(1)], junction: -1 },
];
export const BAYS: BayDef[] = [
  { id: 0, x: -3.05, z: 3.55, entry: 11 },
  { id: 1, x: 0, z: 3.55, entry: 14 },
  { id: 2, x: 3.05, z: 3.55, entry: 12 },
];
/** Junction index → node id. */
export const JUNCTIONS: number[] = NODES.filter((n) => n.junction >= 0).sort((a, b) => a.junction - b.junction).map((n) => n.id);
export const INLET = 0;

/** Longest distance (in moves) from each node to a bay; used for downstream-first order. */
export const DIST: number[] = (() => {
  const memo = new Map<number, number>();
  const d = (n: number): number => {
    if (memo.has(n)) return memo.get(n)!;
    const v = 1 + Math.max(...NODES[n].next.map((t) => (t < 0 ? 0 : d(t))));
    memo.set(n, v);
    return v;
  };
  return NODES.map((n) => d(n.id));
})();
/** Downstream-first processing order. */
export const ORDER: number[] = NODES.map((n) => n.id).sort((a, b) => DIST[a] - DIST[b] || a - b);

/** Set of bays reachable from each node. */
export const REACH: number[][] = (() => {
  const memo = new Map<number, Set<number>>();
  const r = (n: number): Set<number> => {
    if (memo.has(n)) return memo.get(n)!;
    const s = new Set<number>();
    for (const t of NODES[n].next) if (t < 0) s.add(-1 - t); else for (const b of r(t)) s.add(b);
    memo.set(n, s);
    return s;
  };
  return NODES.map((n) => [...r(n.id)].sort());
})();

export interface Config {
  bayCap: number;
  bufferCap: number;
  /** Turns a bay stays closed after a clear while its beaver hauls the logs to the dam. */
  haulTurns: number;
  /** Turns a pen stays closed after the beaver tidies out a full mixed pen. */
  tidyTurns: number;
  /** Chance an inlet item is calm water (no log), ramping linearly from start to end. */
  gapStart: number;
  gapEnd: number;
  rampTurns: number;
  clearPts: number;
  deliverPts: number;
  /** Bonus per extra bay clearing on the same turn. */
  comboPts: number;
}
export const DEFAULT_CONFIG: Config = {
  bayCap: 4, bufferCap: 3, haulTurns: 6, tidyTurns: 12,
  gapStart: 0.4, gapEnd: 0, rampTurns: 40,
  clearPts: 100, deliverPts: 5, comboPts: 150,
};

export interface Bay { logs: Log[]; haul: number; dams: number; /** closed because a full mixed pen is being tidied (no points) */ tidy?: boolean }

export type TurnEvent =
  | { kind: 'move'; log: Log; from: number; to: number }
  | { kind: 'enter'; log: Log; from: number; bay: number; slot: number }
  | { kind: 'blocked'; log: Log; at: number }
  | { kind: 'clear'; bay: number; wood: Wood; logs: Log[]; points: number }
  | { kind: 'combo'; bays: number[]; points: number }
  | { kind: 'reopen'; bay: number }
  | { kind: 'tidy'; bay: number; logs: Log[] }
  | { kind: 'arrive'; log: Log | null }
  | { kind: 'release'; log: Log }
  | { kind: 'over'; reason: 'overflow' | 'jam' };

/** mulberry32 with explicit, copyable state. */
export class SRng {
  constructor(public s: number) { this.s = s >>> 0; }
  float(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.float() * n); }
}

export interface Score { total: number; clears: number; delivered: number; combos: number }

export class Game {
  readonly cfg: Config;
  readonly seed: number;
  river: (Log | null)[] = NODES.map(() => null);
  bays: Bay[] = BAYS.map(() => ({ logs: [], haul: 0, dams: 0 }));
  /** Junction gates: 0 = first successor (left), 1 = second (right). */
  gates: number[] = JUNCTIONS.map(() => 0);
  buffer: Log[] = [];
  /** Next items arriving at the inlet; null = calm water. */
  preview: (Wood | null)[] = [];
  turn = 0;
  over = false;
  reason: 'overflow' | 'jam' | null = null;
  score: Score = { total: 0, clears: 0, delivered: 0, combos: 0 };
  private rng: SRng;
  private bag: Wood[] = [];
  private nextId = 1;
  /** Items drawn so far (drives the swelling river). */
  private drawn = 0;

  constructor(seed: number, cfg: Config = DEFAULT_CONFIG) {
    this.seed = seed >>> 0;
    this.cfg = cfg;
    this.rng = new SRng(this.seed ^ 0x9e3779b9);
    // a gentle start: two logs already floating and two logs previewed
    this.river[1] = this.newLog(this.drawWood());
    this.river[0] = this.newLog(this.drawWood());
    this.preview = [this.drawWood(), this.drawWood()];
    this.drawn = 0;
  }

  private newLog(wood: Wood): Log { return { id: this.nextId++, wood }; }

  /** Shuffled bag of two of each wood keeps the mix fair without being predictable. */
  private drawWood(): Wood {
    if (!this.bag.length) {
      this.bag = [0, 0, 1, 1, 2, 2];
      for (let i = this.bag.length - 1; i > 0; i--) { const j = this.rng.int(i + 1); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
    }
    return this.bag.pop()!;
  }

  gapChance(n = this.drawn): number {
    const c = this.cfg;
    const k = Math.min(1, n / Math.max(1, c.rampTurns));
    return c.gapStart + (c.gapEnd - c.gapStart) * k;
  }

  private drawItem(): Wood | null {
    const gap = this.rng.float() < this.gapChance();
    this.drawn++;
    // never two calm turns in a row: keeps the river busy and the preview meaningful
    if (gap && this.preview[this.preview.length - 1] !== null) return null;
    return this.drawWood();
  }

  clone(reseed?: number): Game {
    const g = Object.create(Game.prototype) as Game;
    Object.assign(g, this);
    (g as { cfg: Config }).cfg = this.cfg;
    g.river = this.river.slice();
    g.bays = this.bays.map((b) => ({ logs: b.logs.slice(), haul: b.haul, dams: b.dams }));
    g.gates = this.gates.slice();
    g.buffer = this.buffer.slice();
    g.preview = this.preview.slice();
    g.score = { ...this.score };
    g.bag = this.bag.slice();
    g.rng = new SRng(reseed ?? this.rng.s);
    if (reseed !== undefined) g.bag = [];
    return g;
  }

  /** Where the log on `node` would go with the given gates (node id >= 0, bay < 0). */
  target(node: number, gates = this.gates): number {
    const n = NODES[node];
    return n.junction >= 0 ? n.next[gates[n.junction]] : n.next[0];
  }

  bayOpen(b: number): boolean { return this.bays[b].haul === 0 && this.bays[b].logs.length < this.cfg.bayCap; }

  toggle(j: number): void {
    if (this.over || j < 0 || j >= this.gates.length) return;
    this.gates[j] ^= 1;
  }
  setGates(g: number[]): void { if (!this.over) this.gates = g.slice(0, JUNCTIONS.length); }

  /**
   * Resolve one movement step without mutating: returns the new river, bay arrivals
   * and per-log results. Downstream-first so chains move together and merges are fair.
   */
  resolveMoves(gates = this.gates): { river: (Log | null)[]; moves: TurnEvent[]; entered: { bay: number; log: Log; from: number }[] } {
    const cur = this.river.slice();
    const moves: TurnEvent[] = [];
    const entered: { bay: number; log: Log; from: number }[] = [];
    const bayTaken = new Set<number>();
    for (const node of ORDER) {
      const log = this.river[node];
      if (!log) continue;
      const t = this.target(node, gates);
      if (t < 0) {
        const b = -1 - t;
        if (this.bayOpen(b) && !bayTaken.has(b)) {
          bayTaken.add(b);
          cur[node] = null;
          entered.push({ bay: b, log, from: node });
          moves.push({ kind: 'enter', log, from: node, bay: b, slot: this.bays[b].logs.length });
        } else moves.push({ kind: 'blocked', log, at: node });
      } else if (cur[t] === null) {
        cur[node] = null;
        cur[t] = log;
        moves.push({ kind: 'move', log, from: node, to: t });
      } else moves.push({ kind: 'blocked', log, at: node });
    }
    return { river: cur, moves, entered };
  }

  /** True if this gate setting lets at least one log move. */
  anyMoves(gates: number[]): boolean {
    return this.resolveMoves(gates).moves.some((m) => m.kind !== 'blocked');
  }

  /** All 2^J gate settings. */
  static allSettings(): number[][] {
    const out: number[][] = [];
    for (let m = 0; m < 1 << JUNCTIONS.length; m++) out.push(JUNCTIONS.map((_, j) => (m >> j) & 1));
    return out;
  }

  /** Exhaustive deadlock check: nothing can ever change again. */
  isJammed(): boolean {
    if (this.river[INLET] === null) return false;
    if (this.bays.some((b) => b.haul > 0)) return false;
    return !Game.allSettings().some((g) => this.anyMoves(g));
  }

  advance(): TurnEvent[] {
    if (this.over) return [];
    const ev: TurnEvent[] = [];
    this.turn++;
    // 1. river
    const r = this.resolveMoves();
    this.river = r.river;
    ev.push(...r.moves);
    // 2. bays
    const cleared: number[] = [];
    const tidied: number[] = [];
    const wasHauling = this.bays.map((b) => b.haul > 0);
    for (const e of r.entered) {
      const b = this.bays[e.bay];
      b.logs.push(e.log);
      this.score.delivered++;
      this.score.total += this.cfg.deliverPts;
      const same = b.logs.filter((l) => l.wood === e.log.wood);
      if (same.length >= 3) {
        const gone = same.slice(0, 3);
        b.logs = b.logs.filter((l) => !gone.includes(l));
        b.haul = this.cfg.haulTurns;
        b.tidy = false;
        b.dams++;
        this.score.clears++;
        this.score.total += this.cfg.clearPts;
        cleared.push(e.bay);
        ev.push({ kind: 'clear', bay: e.bay, wood: e.log.wood, logs: gone, points: this.cfg.clearPts });
      } else if (b.logs.length >= this.cfg.bayCap) {
        // a full pen with no three alike: the beaver tidies it out (no points) and the pen closes for a while
        const gone = b.logs;
        b.logs = [];
        b.haul = this.cfg.tidyTurns;
        b.tidy = true;
        cleared.push(e.bay);
        tidied.push(e.bay);
        ev.push({ kind: 'tidy', bay: e.bay, logs: gone });
      }
    }
    if (cleared.length - tidied.length >= 2) {
      const pts = this.cfg.comboPts * (cleared.length - tidied.length - 1);
      this.score.total += pts;
      this.score.combos++;
      ev.push({ kind: 'combo', bays: cleared.filter((c) => !tidied.includes(c)), points: pts });
    }
    this.bays.forEach((b, i) => {
      if (wasHauling[i] && !cleared.includes(i)) {
        b.haul--;
        if (b.haul === 0) ev.push({ kind: 'reopen', bay: i });
      }
    });
    // 3. inlet
    const item = this.preview.shift()!;
    const arriving = item === null ? null : this.newLog(item);
    if (arriving) this.buffer.push(arriving);
    ev.push({ kind: 'arrive', log: arriving });
    if (this.river[INLET] === null && this.buffer.length) {
      const log = this.buffer.shift()!;
      this.river[INLET] = log;
      ev.push({ kind: 'release', log });
    }
    this.preview.push(this.drawItem());
    // 4. end checks
    if (this.buffer.length > this.cfg.bufferCap) { this.over = true; this.reason = 'overflow'; }
    else if (this.isJammed()) { this.over = true; this.reason = 'jam'; }
    if (this.over) ev.push({ kind: 'over', reason: this.reason! });
    return ev;
  }

  /** Every log currently visible anywhere (river, bays, buffer). */
  allLogs(): Log[] {
    return [...this.river.filter((l): l is Log => !!l), ...this.bays.flatMap((b) => b.logs), ...this.buffer];
  }

  /** Nodes whose log would be blocked with the current gates (for the view's warning marks). */
  blockedNow(): number[] {
    return this.resolveMoves().moves.filter((m) => m.kind === 'blocked').map((m) => (m as { at: number }).at);
  }
}
