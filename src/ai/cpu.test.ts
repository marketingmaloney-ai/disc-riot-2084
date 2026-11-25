import { describe, expect, it } from 'vitest';
import { createGame, step } from '../sim/game';
import { CpuPlayer, DIFFICULTIES } from './cpu';
import { NEUTRAL, styleFor, type CpuStyle } from './styles';

/** FNV-1a over every tick's positions and scores: any change in how the CPU plays changes the hash. */
function fingerprint(p1: string, p2: string, seed: number, style?: CpuStyle): string {
  const g = createGame(p1, p2);
  const ai = [new CpuPlayer(0, DIFFICULTIES.hard, seed * 7 + 1, style), new CpuPlayer(1, DIFFICULTIES.hard, seed * 13 + 5, style)];
  let h = 0x811c9dc5;
  const add = (v: number) => { for (const c of v.toFixed(6)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); } };
  for (let t = 0; t < 60 * 600 && g.phase !== 'matchEnd'; t++) {
    step(g, [ai[0].think(g), ai[1].think(g)]);
    for (const p of g.players) { add(p.x); add(p.z); }
    add(g.disc.x); add(g.disc.z); add(g.score[0]); add(g.score[1]);
  }
  return (h >>> 0).toString(16);
}

// recorded from the CPU before styles existed (2026-11-25, commit 98a1e48)
const ORIGINAL: [string, string, number, string][] = [
  ['vega', 'kaito', 1, 'b0c74880'],
  ['vega', 'kaito', 2, 'e85f391b'],
  ['vega', 'kaito', 3, 'e25ddea9'],
  ['zara', 'brick', 1, '9f081a3a'],
  ['zara', 'brick', 2, 'c358fbb0'],
  ['zara', 'brick', 3, '8999b45a'],
  ['nova', 'saki', 1, '6004af20'],
  ['nova', 'saki', 2, '5f45d780'],
  ['nova', 'saki', 3, '8d569a76'],
];

describe('cpu styles', () => {
  it('neutral style plays exactly like the original CPU', () => {
    for (const [a, b, seed, hash] of ORIGINAL) expect([a, b, seed, fingerprint(a, b, seed, NEUTRAL)]).toEqual([a, b, seed, hash]);
  });
  it('an unknown fighter plays neutral', () => expect(styleFor('nobody')).toBe(NEUTRAL));
});
