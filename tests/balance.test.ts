/**
 * Bot comparison. The assertion always runs; the detailed report is opt-in:
 *   BALANCE=1 npx vitest run tests/balance.test.ts --disableConsoleIntercept
 *   BALANCE=1 VARIANTS='{"haulTurns":5};{"haulTurns":7}' npx vitest run tests/balance.test.ts --disableConsoleIntercept
 */
import { it, expect } from 'vitest';
import { playOut, type Strategy } from '../src/game/bots';
import { DEFAULT_CONFIG, type Config } from '../src/game/rules';
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SEEDS = Array.from({ length: 12 }, (_, i) => 101 + i);
const STRATS: Strategy[] = ['random', 'never', 'greedy', 'lookahead'];

function runAll(cfg: Config) {
  return Object.fromEntries(STRATS.map((s) => [s, SEEDS.map((seed) => playOut(seed, s, cfg))])) as Record<Strategy, ReturnType<typeof playOut>[]>;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function report(cfg: Config = DEFAULT_CONFIG, label = 'default') {
  const all = runAll(cfg);
  const lines: string[] = [`config ${label}: ${JSON.stringify(cfg)}`];
  for (const strat of STRATS) {
    const rs = all[strat];
    const turns = rs.map((r) => r.turns).sort((a, b) => a - b);
    lines.push(`${strat.padEnd(9)} score ${mean(rs.map((r) => r.score)).toFixed(1).padStart(7)} clears ${mean(rs.map((r) => r.clears)).toFixed(1).padStart(5)} combos ${mean(rs.map((r) => r.combos)).toFixed(2)} turns mean ${mean(turns).toFixed(1)} [min ${turns[0]} med ${turns[turns.length >> 1]} max ${turns[turns.length - 1]}] overflow ${rs.filter((r) => r.reason === 'overflow').length} jam ${rs.filter((r) => r.reason === 'jam').length} cap ${rs.filter((r) => r.reason === 'cap').length}`);
    lines.push(`          per-seed scores ${rs.map((r) => `${r.seed}:${r.score}`).join(' ')}`);
  }
  console.log(lines.join('\n'));
}

it('greedy and lookahead clearly beat random and never-switch on every metric, over 12 seeds', () => {
  const all = runAll(DEFAULT_CONFIG);
  const m = Object.fromEntries(STRATS.map((s) => [s, { score: mean(all[s].map((r) => r.score)), turns: mean(all[s].map((r) => r.turns)), clears: mean(all[s].map((r) => r.clears)) }])) as Record<Strategy, { score: number; turns: number; clears: number }>;
  for (const good of ['greedy', 'lookahead'] as const) for (const bad of ['random', 'never'] as const) {
    expect(m[good].score, `${good} vs ${bad}`).toBeGreaterThan(m[bad].score * 4);
    expect(m[good].clears).toBeGreaterThan(m[bad].clears + 5);
    expect(m[good].turns).toBeGreaterThan(m[bad].turns);
  }
  // per seed too: a deliberate router beats random on every single seed
  for (let i = 0; i < SEEDS.length; i++) expect(all.greedy[i].score).toBeGreaterThan(all.random[i].score);
  // a session of decent play lasts roughly 40–100 turns, and nobody plays forever
  expect(m.greedy.turns).toBeGreaterThan(40);
  expect(m.lookahead.turns).toBeLessThan(120);
  for (const r of [...all.greedy, ...all.lookahead]) expect(r.reason).not.toBe('cap');
}, 120000);

it.skipIf(!env.BALANCE)('balance report', () => {
  const variants = (env.VARIANTS ?? '').split(';').filter(Boolean);
  if (!variants.length) report();
  for (const v of variants) report({ ...DEFAULT_CONFIG, ...JSON.parse(v) }, v);
}, 1200000);
