import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../sim/characters';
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

/** Per-fighter habits measured over every pairing, both sides. */
function measure(seeds: number) {
  const m: Record<string, { ticks: number; dash: number; power: number; catches: number; waitX: number; waitN: number; toss: number; holds: number; fancy: number; shots: number; alt: number; aims: number }> = {};
  for (const c of CHARACTERS) m[c.id] = { ticks: 0, dash: 0, power: 0, catches: 0, waitX: 0, waitN: 0, toss: 0, holds: 0, fancy: 0, shots: 0, alt: 0, aims: 0 };
  for (const a of CHARACTERS) for (const b of CHARACTERS) {
    if (a.id === b.id) continue;
    for (let seed = 1; seed <= seeds; seed++) {
      const g = createGame(a.id, b.id);
      const ai = [new CpuPlayer(0, DIFFICULTIES.hard, seed * 7 + 1), new CpuPlayer(1, DIFFICULTIES.hard, seed * 13 + 5)];
      const aim = [0, 0];
      for (let t = 0; t < 60 * 600 && g.phase !== 'matchEnd'; t++) {
        step(g, [ai[0].think(g), ai[1].think(g)]);
        for (const p of g.players) {
          const s = m[p.charId];
          s.ticks++;
          if (g.phase === 'play' && g.disc.mode === 'held' && g.disc.holder === 1 - p.idx && (p.state === 'idle' || p.state === 'walk')) { s.waitX += Math.abs(p.x); s.waitN++; }
        }
        for (const e of g.events) {
          if (e.p !== 0 && e.p !== 1) continue;
          const s = m[g.players[e.p].charId];
          if (e.type === 'dash') s.dash++;
          if (e.type === 'catch') s.catches++;
          if (e.type === 'supersonic') s.power++;
          if (e.type === 'toss') { s.toss++; s.holds++; }
          if (e.type === 'curve' || e.type === 'lob') s.fancy++;
          if (e.type === 'throw' || e.type === 'supersonic' || e.type === 'lob') { s.shots++; s.holds++; }
          if (e.type === 'throw' && Math.abs(g.disc.vz) > 1) {
            const dir = Math.sign(g.disc.vz);
            if (aim[e.p]) { s.aims++; if (dir !== aim[e.p]) s.alt++; }
            aim[e.p] = dir;
          }
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(m).map(([id, s]) => [id, {
    dashPerMin: (s.dash / s.ticks) * 3600, power: s.power / s.catches, waitX: s.waitX / s.waitN, toss: s.toss / s.holds, fancy: s.fancy / s.shots, alt: s.alt / s.aims,
  }]));
}

describe('fighter styles', () => {
  it('show up in play', () => {
    const m = measure(4);
    console.log(Object.entries(m).map(([id, v]) => `${id.padEnd(7)} ${Object.entries(v).map(([k, n]) => `${k} ${n.toFixed(2)}`).join('  ')}`).join('\n'));
    const top = (k: string) => Object.entries(m).sort((x, y) => (y[1] as Record<string, number>)[k] - (x[1] as Record<string, number>)[k])[0][0];
    const low = (k: string) => Object.entries(m).sort((x, y) => (x[1] as Record<string, number>)[k] - (y[1] as Record<string, number>)[k])[0][0];
    expect({ dash: top('dashPerMin'), power: top('power'), net: low('waitX'), deep: top('waitX'), toss: top('toss'), fancy: top('fancy'), alt: top('alt') })
      .toEqual({ dash: 'kaito', power: 'roxy', net: 'brick', deep: 'zara', toss: 'diesel', fancy: 'saki', alt: 'nova' });
  }, 120000);
  it('keep the CPU deterministic', () => expect(fingerprint('saki', 'diesel', 5)).toBe(fingerprint('saki', 'diesel', 5)));
});
