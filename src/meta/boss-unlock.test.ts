import { beforeEach, describe, expect, it } from 'vitest';
import { CHARACTERS } from '../sim/characters';
import { createGame } from '../sim/game';
import { ACHIEVEMENTS } from './achievements';
import { charProfile } from './progress';
import { allUnlocked, BOSS_ID, earnBoss, earnUnlock, isLockedFighter, isUnlocked, LOCKED_FIGHTERS, playable, resetStore, rivalPool, unlockedBy, upgradeable } from './store';
import { MatchTracker } from './tracker';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  resetStore();
});

describe('unlocking Jett', () => {
  it('starts locked and is earned once, for good', () => {
    expect([isUnlocked(BOSS_ID), unlockedBy(BOSS_ID)]).toEqual([false, null]);
    expect(earnBoss()).toBe(true);
    expect(earnBoss()).toBe(false);
    resetStore();
    expect([isUnlocked(BOSS_ID), unlockedBy(BOSS_ID)]).toEqual([true, 'earned']);
  });
  it('is never bought: the full roster purchase leaves him locked', () => {
    mem.set('discriot2084.unlocks.v1', JSON.stringify({ earned: [], bought: ['com.maloneymarketing.discriot2084.full_roster'] }));
    resetStore();
    expect(LOCKED_FIGHTERS.every(isUnlocked)).toBe(true);
    expect(isUnlocked(BOSS_ID)).toBe(false);
    expect(allUnlocked()).toBe(true);
    expect([isLockedFighter(BOSS_ID), earnUnlock(BOSS_ID)]).toEqual([false, false]);
  });
  it('shows on select screens, but only fights, upgrades and demos once unlocked', () => {
    expect(playable().map((c) => c.id)).toEqual([...CHARACTERS.map((c) => c.id), 'jett']);
    expect([rivalPool().includes('jett'), upgradeable().some((c) => c.id === 'jett')]).toEqual([false, false]);
    earnBoss();
    expect([rivalPool().includes('jett'), upgradeable().some((c) => c.id === 'jett')]).toEqual([true, true]);
  });
  it('has a profile, and beating him never counts toward NO RIVALS', () => {
    expect(charProfile('jett').levels.speed).toBe(0);
    const g = createGame('vega', 'jett');
    new MatchTracker(0, 'vega', 'jett', 'sunset', 'hard').onEvents([{ type: 'matchEnd', p: 0 }], g);
    expect(charProfile('vega').stats.wins).toBe(1);
    expect(charProfile('vega').stats.rivalsBeaten).toEqual([]);
    expect(ACHIEVEMENTS.find((a) => a.id === 'rivals')!.progress(charProfile('vega').stats)[1]).toBe(7);
  });
});
