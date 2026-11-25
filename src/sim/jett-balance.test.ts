/** Unlocked Jett against the eight (hard vs hard, both sides): `JETT=40 npx vitest run src/sim/jett-balance.test.ts --silent=false`. Spec: 40 to 60%. Skipped in normal runs. */
import { describe, expect, it } from 'vitest';
import { CpuPlayer, DIFFICULTIES } from '../ai/cpu';
import { CHARACTERS, JETT } from './characters';
import { createGame, step } from './game';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const N = Number(env.JETT ?? 0);
function winner(a: string, b: string, seed: number) {
  const g = createGame(a, b);
  const ai = [new CpuPlayer(0, DIFFICULTIES.hard, seed * 7 + 1), new CpuPlayer(1, DIFFICULTIES.hard, seed * 13 + 5)];
  for (let t = 0; t < 36000 && g.phase !== 'matchEnd'; t++) step(g, [ai[0].think(g), ai[1].think(g)]);
  return g.matchWinner;
}
describe.runIf(N > 0)('unlocked Jett', () => {
  it('lands in 40 to 60% against the roster', () => {
    const rows = CHARACTERS.map((c, k) => {
      let w = 0;
      for (let s = 1; s <= N; s++) w += Number(winner(JETT.id, c.id, k * 10000 + s) === 0) + Number(winner(c.id, JETT.id, k * 10000 + 5000 + s) === 1);
      return { id: c.id, w };
    });
    const overall = rows.reduce((n, r) => n + r.w, 0) / (rows.length * N * 2);
    console.log(`\n=== JETT, ${N * 2} per fighter: ${rows.map((r) => `${r.id} ${Math.round((50 * r.w) / N)}%`).join(' · ')} · overall ${Math.round(100 * overall)}%`);
    expect(overall).toBeGreaterThanOrEqual(0.4);
    expect(overall).toBeLessThanOrEqual(0.6);
  }, 900000);
});
