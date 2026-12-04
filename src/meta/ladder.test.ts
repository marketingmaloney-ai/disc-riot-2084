/**
 * Campaign run-length check: `LADDER=200 npx vitest run src/meta/ladder.test.ts --silent=false`
 * Plays whole ladders with a CPU stand-in (human assists on, neutral style) for every fighter and Jett's own run (FIGHTERS=jett,vega to pick). Skipped in normal runs.
 * The stand-in is a quarter of the way from EASY to NORMAL: the NORMAL one this was first tuned with wins far more than the owner did on a phone.
 */
import { describe, expect, it } from 'vitest';
import { CpuPlayer, DIFFICULTIES, type Difficulty } from '../ai/cpu';
import { NEUTRAL } from '../ai/styles';
import { CHARACTERS, JETT } from '../sim/characters';
import { courtRules } from '../sim/courts';
import { createGame, step } from '../sim/game';
import type { StatLevels } from '../sim/types';
import { BOSS_LEVEL, bossOf, LEVELS, RIVALS } from './campaign';

const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const N = Number(env.LADDER ?? 0);
const COURTS = ['sunset', 'pier', 'lagoon', 'orbital'];
const all = (n: number): StatLevels => ({ speed: n, power: n, technique: n, reflex: n });

function mulberry(seed: number) {
  return () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const E = DIFFICULTIES.easy, M = DIFFICULTIES.normal, part = (a: number, b: number) => a + (b - a) * Number(env.PLAYER ?? 0.25);
const PLAYER: Difficulty = { reaction: part(E.reaction, M.reaction), error: part(E.error, M.error), supersonic: part(E.supersonic, M.supersonic), dash: part(E.dash, M.dash), variety: part(E.variety, M.variety), holdMin: part(E.holdMin, M.holdMin), holdMax: part(E.holdMax, M.holdMax) };
/** Does the stand-in win this level? */
function playLevel(me: string, foe: string, level: number, lv: StatLevels, seed: number): boolean {
  const L = LEVELS[level - 1];
  const g = createGame(me, foe, courtRules(COURTS[L.arena]), [lv, all(L.opp)], [true, false], level === BOSS_LEVEL);
  const ai = [new CpuPlayer(0, PLAYER, seed * 7 + 1, NEUTRAL), new CpuPlayer(1, L.diff, seed * 13 + 5)];
  for (let t = 0; t < 36000 && g.phase !== 'matchEnd'; t++) step(g, [ai[0].think(g), ai[1].think(g)]);
  return g.matchWinner === 0;
}

describe.runIf(N > 0)('campaign ladder', () => {
  const HALF: StatLevels = { speed: 2, power: 3, technique: 3, reflex: 2 };
  // a first clear starts with nothing and earns upgrades on the way: half of them by match 23
  const growing = (n: number): StatLevels => { const k = Math.min(1, (n - 1) / 22); return { speed: Math.floor(HALF.speed * k), power: Math.floor(HALF.power * k), technique: Math.floor(HALF.technique * k), reflex: Math.floor(HALF.reflex * k) }; };
  for (const [label, lvAt] of [['no upgrades', () => all(0)], ['first clear (earning upgrades)', growing], ['half upgrades', () => HALF]] as [string, (n: number) => StatLevels][]) {
    it(label, () => {
      const wins = LEVELS.map(() => [0, 0]);
      const lines: string[] = [];
      const only = env.FIGHTERS?.split(',');
      const runners = [...CHARACTERS, JETT].filter((c) => !only || only.includes(c.id)); // Jett runs his own ladder (Zara is his boss)
      for (const c of runners) {
        const lens: number[] = [];
        const boss = [0, 0];
        for (let r = 0; r < N; r++) {
          const rand = mulberry(r * 101 + c.id.charCodeAt(0) * 7919 + c.id.charCodeAt(1));
          const six = CHARACTERS.map((x) => x.id).filter((x) => x !== c.id && x !== RIVALS[c.id] && x !== bossOf(c.id)).sort(() => rand() - 0.5);
          const order = [...six, RIVALS[c.id], bossOf(c.id)];
          let level = 1, n = 0;
          while (n < 120) {
            n++;
            const won = playLevel(c.id, order[level - 1], level, lvAt(n), Math.floor(rand() * 1e9));
            wins[level - 1][0] += won ? 1 : 0; wins[level - 1][1]++;
            if (level === BOSS_LEVEL) { boss[0] += won ? 1 : 0; boss[1]++; }
            if (won && level === BOSS_LEVEL) break;
            level = won ? level + 1 : Math.max(1, level - 1);
          }
          lens.push(n);
        }
        lens.sort((a, b) => a - b);
        lines.push(`${c.id.padEnd(7)} median ${lens[Math.floor(N / 2)]}  p90 ${lens[Math.floor(N * 0.9)]}  over 60: ${Math.round((100 * lens.filter((x) => x > 60).length) / N)}%  boss ${Math.round((100 * boss[0]) / Math.max(1, boss[1]))}%`);
      }
      console.log(`\n=== LADDER, ${label}, ${N} runs each ===\n${lines.join('\n')}\nwin rate by level: ${wins.map(([w, n]) => `${Math.round((100 * w) / Math.max(1, n))}%`).join(' ')}`);
      expect(lines.length).toBe(runners.length);
    }, 900000);
  }
});
