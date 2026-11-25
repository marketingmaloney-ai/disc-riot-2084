import { describe, expect, it } from 'vitest';
import { CpuPlayer, DIFFICULTIES } from '../ai/cpu';
import { BOSS_STATS, CHARACTERS, JETT, charById } from './characters';
import { createGame, step } from './game';
import * as C from './constants';
import { NO_INPUT } from './types';

const boss = () => createGame('vega', 'jett', undefined, [], [true, false], true);
/** End the current set with this score. */
function endSetWith(g: ReturnType<typeof createGame>, a: number, b: number) {
  g.phase = 'play' as typeof g.phase; g.score = [a, b]; g.setTime = 0; g.disc.mode = 'dead';
  const seen: string[] = [];
  for (let i = 0; i < 60 * 8 && g.phase !== 'matchEnd'; i++) {
    step(g, [NO_INPUT, NO_INPUT]);
    seen.push(...g.events.map((e) => e.type));
    if (seen.includes('setEnd')) break;
  }
  return seen;
}

describe('Jett Riot', () => {
  it('is not one of the eight', () => {
    expect(CHARACTERS.length).toBe(8);
    expect(CHARACTERS.some((c) => c.id === 'jett')).toBe(false);
    expect(charById('jett')).toBe(JETT);
  });
  it('boss flag gives player 2 the boss stats', () => {
    const p = boss().players[1];
    expect([p.speed, p.power, p.curve]).toEqual([BOSS_STATS.speed, BOSS_STATS.power, BOSS_STATS.curve]);
    expect(p.catchR).toBeCloseTo(C.CATCH_RADIUS * BOSS_STATS.reach);
    expect(p.speed).toBeGreaterThan(Math.max(...CHARACTERS.map((c) => c.speed)));
    expect(p.power).toBeGreaterThan(Math.max(...CHARACTERS.map((c) => c.power)));
  });
  it('without the flag he is the normal Jett', () => {
    const g = createGame('vega', 'jett');
    expect([g.boss, g.gear, g.players[1].speed, g.players[1].power]).toEqual([false, false, JETT.speed, JETT.power]);
    expect(endSetWith(g, 12, 3)).not.toContain('gear');
    expect(g.gear).toBe(false);
  });
  it('losing a set lights the rockets, once', () => {
    const g = boss();
    expect(endSetWith(g, 12, 3)).toContain('gear');
    expect(g.gear).toBe(true);
    expect(g.players[1].speed).toBeCloseTo(BOSS_STATS.speed * 1.04);
    expect(endSetWith(g, 12, 3)).not.toContain('gear');
    expect(g.players[1].speed).toBeCloseTo(BOSS_STATS.speed * 1.04);
  });
  it('a tied set or a set he wins does not', () => {
    const a = boss(); endSetWith(a, 6, 6);
    const b = boss(); endSetWith(b, 3, 12);
    expect([a.gear, b.gear]).toEqual([false, false]);
  });
  it('his supers all fire in real matches', () => {
    const fired = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const g = createGame('brick', 'jett', undefined, [], [false, false], true);
      const ai = [new CpuPlayer(0, DIFFICULTIES.hard, seed), new CpuPlayer(1, DIFFICULTIES.hard, seed + 50)];
      for (let t = 0; t < 36000 && g.phase !== 'matchEnd'; t++) { step(g, [ai[0].think(g), ai[1].think(g)]); g.events.forEach((e) => e.type === 'super' && e.p === 1 && fired.add(e.v ?? 0)); }
      expect(g.phase).toBe('matchEnd');
    }
    expect([...fired].sort()).toEqual([0, 1, 2]);
  });
  it('boss matches are deterministic', () => {
    const run = () => { const g = boss(); const ai = [new CpuPlayer(0, DIFFICULTIES.hard, 3), new CpuPlayer(1, DIFFICULTIES.hard, 4)]; for (let t = 0; t < 4000; t++) step(g, [ai[0].think(g), ai[1].think(g)]); return JSON.stringify([g.players, g.disc, g.score]); };
    expect(run()).toBe(run());
  });
});
