import { beforeEach, describe, expect, it } from 'vitest';
import { CHARACTERS, JETT } from '../sim/characters';
import { best, bossOf, clears, getRun, LEVELS, markSeen, opponent, recordResult, resetCache, RIVALS, startRun } from './campaign';

const KEY = 'discriot2084.campaign.v1';
const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  resetCache();
});
const reload = () => resetCache();

describe('campaign ladder', () => {
  it('has 8 levels with the spec arenas and bands', () => {
    expect(LEVELS.map((l) => l.arena)).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
    expect(LEVELS.map((l) => l.band)).toEqual(['easy', 'easy', 'normal', 'normal', 'normal', 'hard', 'hard', 'hard']);
  });
  it('rivals are mutual', () => { for (const c of CHARACTERS) expect(RIVALS[RIVALS[c.id]]).toBe(c.id); });
  it('meets the six others in random order, then the rival, then Jett', () => {
    for (const c of CHARACTERS) {
      const run = startRun(c.id);
      expect(run.order[6]).toBe(RIVALS[c.id]);
      expect([...run.order].sort()).toEqual(CHARACTERS.map((x) => x.id).filter((x) => x !== c.id).sort());
      expect(opponent({ ...run, level: 8 }, c.id)).toBe('jett');
    }
    const orders = new Set(Array.from({ length: 20 }, () => startRun('vega').order.join()));
    expect(orders.size).toBeGreaterThan(5);
  });
  it("Jett's own run: six others, Nova as rival, Zara as the boss, and it survives a reload", () => {
    const run = startRun(JETT.id);
    expect(run.order[6]).toBe('nova');
    expect([...run.order].sort()).toEqual(CHARACTERS.map((x) => x.id).filter((x) => x !== 'zara').sort());
    expect(bossOf(JETT.id)).toBe('zara');
    expect(opponent({ ...run, level: 8 }, JETT.id)).toBe('zara');
    recordResult(JETT.id, true); reload();
    expect(getRun(JETT.id)!.level).toBe(2);
    for (let i = 0; i < 6; i++) recordResult(JETT.id, true);
    expect(recordResult(JETT.id, true)).toMatchObject({ from: 8, cleared: true });
    expect(clears(JETT.id)).toBe(1);
  });
  it('a win climbs, a loss drops one, a loss on level 1 stays', () => {
    startRun('vega');
    expect(recordResult('vega', false)).toMatchObject({ from: 1, to: 1 });
    expect(recordResult('vega', true)).toMatchObject({ from: 1, to: 2 });
    expect(recordResult('vega', true)).toMatchObject({ from: 2, to: 3 });
    const third = opponent(getRun('vega')!, 'vega');
    expect(recordResult('vega', false)).toMatchObject({ from: 3, to: 2 });
    recordResult('vega', true);
    expect(opponent(getRun('vega')!, 'vega')).toBe(third); // the rematch is the same fighter
    expect(getRun('vega')).toMatchObject({ losses: 2, matches: 5 });
  });
  it('losing to the boss sends you back to your rival', () => {
    startRun('kaito');
    for (let i = 0; i < 7; i++) recordResult('kaito', true);
    expect(recordResult('kaito', false)).toMatchObject({ from: 8, to: 7 });
    expect(opponent(getRun('kaito')!, 'kaito')).toBe(RIVALS.kaito);
  });
  it('beating the boss clears the run and keeps the best match count', () => {
    startRun('nova');
    for (let i = 0; i < 7; i++) recordResult('nova', true);
    expect(recordResult('nova', true)).toMatchObject({ from: 8, to: 8, cleared: true, firstClear: true });
    expect([getRun('nova'), clears('nova'), best('nova')]).toEqual([null, 1, 8]);
    startRun('nova'); recordResult('nova', false);
    for (let i = 0; i < 8; i++) recordResult('nova', true);
    expect([clears('nova'), best('nova')]).toEqual([2, 8]);
    startRun('saki');
    for (let i = 0; i < 7; i++) recordResult('saki', true);
    expect(recordResult('saki', true)).toMatchObject({ firstClear: false }); // Jett was already beaten
  });
  it('runs are per fighter and survive a reload; nothing changes until a result is recorded', () => {
    startRun('vega'); recordResult('vega', true); startRun('zara'); markSeen('vega', 'intro');
    reload();
    expect([getRun('vega')!.level, getRun('zara')!.level, getRun('vega')!.seen]).toEqual([2, 1, ['intro']]);
    reload();
    expect(getRun('vega')!.level).toBe(2);
  });
  it('a result with no run in progress is ignored', () => {
    expect(recordResult('vega', true)).toMatchObject({ from: 1, to: 1, cleared: false });
    expect(getRun('vega')).toBe(null);
  });
  it('bad saves reset only the bad run', () => {
    startRun('vega'); startRun('kaito'); startRun('nova'); startRun('saki'); startRun('zara');
    const s = JSON.parse(mem.get(KEY)!);
    s.runs.vega.level = 99; s.runs.kaito.order[0] = 'hacker'; s.runs.nova = 5; s.runs.saki.order = ['vega']; s.runs.ghost = { level: 1 };
    s.clears = 'lots';
    mem.set(KEY, JSON.stringify(s)); reload();
    expect([getRun('vega'), getRun('kaito'), getRun('nova'), getRun('saki')]).toEqual([null, null, null, null]);
    expect(getRun('zara')!.level).toBe(1);
    expect(clears('zara')).toBe(0);
    mem.set(KEY, '{nope'); reload();
    expect(getRun('zara')).toBe(null);
    startRun('zara'); recordResult('zara', true);
    expect(getRun('zara')!.level).toBe(2);
  });
  it('plays without saving when storage is blocked', () => {
    (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem() { throw new Error(); }, setItem() { throw new Error(); } };
    reload(); startRun('vega'); recordResult('vega', true);
    expect(getRun('vega')!.level).toBe(2);
  });
});
