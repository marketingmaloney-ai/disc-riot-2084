import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../sim/characters';
import { BOSS_REVEAL, STORIES } from '../meta/stories';
import { SceneRunner, sceneSteps } from './story';

const texts = () => [...Object.values(STORIES).flatMap((s) => [...s.intro, ...s.rival, ...s.ending]), ...BOSS_REVEAL.flat()].map((l) => l.text);

describe('story copy', () => {
  it('every fighter has an intro, a rival exchange and an ending', () => {
    for (const c of CHARACTERS) {
      const s = STORIES[c.id];
      expect(s.intro.length).toBeGreaterThanOrEqual(2);
      expect(s.rival.map((l) => l.who === c.id)).toEqual([true, false]);
      expect(s.ending.length).toBeGreaterThanOrEqual(2);
    }
    expect(BOSS_REVEAL.length).toBe(2);
  });
  it('is short enough for a phone and has no em dashes', () => {
    for (const t of texts()) { expect(t.length, t).toBeLessThanOrEqual(120); expect(t).not.toMatch(/[—–]/); }
  });
});

describe('scenes', () => {
  const none = () => false, all = () => true;
  it('use the art when it ships and portraits when it does not', () => {
    expect(sceneSteps('intro', 'vega', all)[0].image).toBe('assets/story/vega/intro.jpg');
    expect(sceneSteps('intro', 'vega', none)[0]).toMatchObject({ image: undefined, portraits: ['vega'] });
    expect(sceneSteps('rival', 'vega', all)[0]).toMatchObject({ portraits: ['vega', 'roxy'] });
    expect(sceneSteps('reveal', 'vega', all).map((s) => s.image)).toEqual(['assets/story/jett/reveal1.jpg', 'assets/story/jett/reveal2.jpg']);
    expect(sceneSteps('reveal', 'jett', all).map((s) => [s.image, s.portraits[0]])).toEqual([['assets/story/jett/bossreveal1.jpg', 'zara'], ['assets/story/jett/bossreveal2.jpg', 'zara']]);
    expect(sceneSteps('rival', 'jett', all)[0]).toMatchObject({ portraits: ['jett', 'nova'] });
    expect(sceneSteps('ending', 'nova', all)[0]).toMatchObject({ video: 'assets/story/nova/ending.mp4', image: 'assets/story/nova/ending.jpg' });
    expect(sceneSteps('ending', 'nova', (p) => p.endsWith('.jpg'))[0]).toMatchObject({ video: undefined, image: 'assets/story/nova/ending.jpg' });
  });
  it('panels whose payoff is at the bottom keep it clear of the caption', () => {
    expect(sceneSteps('reveal', 'vega', all).map((s) => s.low)).toEqual([true, true]);
    expect(CHARACTERS.filter((c) => sceneSteps('ending', c.id, all)[0]?.low).map((c) => c.id).sort()).toEqual(['nova', 'zara']);
    expect(sceneSteps('intro', 'nova', all)[0].low).toBeFalsy();
    // portraits stand at the bottom already, so the caption stays where it was
    expect(sceneSteps('reveal', 'vega', none).some((s) => s.low)).toBe(false);
    expect(sceneSteps('ending', 'nova', none)[0].low).toBeFalsy();
  });
  it('tap through every line of every step, then finish once', () => {
    const steps = sceneSteps('reveal', 'vega', all);
    const seen: string[] = []; let done = 0;
    const r = new SceneRunner(steps, (_s, line) => seen.push(line.text), () => done++);
    r.start();
    for (let i = 0; i < 50; i++) r.advance();
    expect(seen).toEqual(BOSS_REVEAL.flat().map((l) => l.text));
    expect(done).toBe(1);
  });
  it('skip ends it once, even when tapped twice', () => {
    let done = 0;
    const r = new SceneRunner(sceneSteps('intro', 'zara', all), () => {}, () => done++);
    r.start(); r.skip(); r.skip(); r.advance();
    expect(done).toBe(1);
  });
  it('an unknown fighter or a renderer that throws still finishes', () => {
    let done = 0;
    const a = new SceneRunner(sceneSteps('intro', 'nobody', all), () => {}, () => done++); a.start();
    const b = new SceneRunner(sceneSteps('intro', 'vega', all), () => { throw new Error('no canvas'); }, () => done++); b.start();
    expect(done).toBe(2);
  });
});
