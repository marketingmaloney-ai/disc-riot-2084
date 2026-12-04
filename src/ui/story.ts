import { bossOf, RIVALS } from '../meta/campaign';
import { BOSS_REVEAL, STORIES, type Line } from '../meta/stories';
import { loadCharacterArt } from '../render/characterArt';
import { charById, JETT } from '../sim/characters';

/**
 * Story scenes: full-screen comic panels with captions and speech bubbles drawn in code (never in the art).
 * Tap to advance, SKIP to leave. Whatever goes wrong (art missing, a video that won't play), the run goes on.
 */
export type SceneKind = 'intro' | 'rival' | 'reveal' | 'ending';
export interface Step {
  image?: string; video?: string; portraits: string[]; lines: Line[];
  /** The payoff is at the bottom of the art (rockets, skates, the frozen board): caption on top, pan down to it. */
  low?: boolean;
}
export interface SceneHost {
  show: (html: string, cls?: string) => HTMLElement;
  setInput: (h: ((e: { ok: boolean; back: boolean }) => void) | null) => void;
  sound: (name: string) => void;
  has: (path: string) => boolean; // does this build ship that asset
  muted?: () => boolean; // the game's sound is off
}

/** What a scene shows. Art that isn't in the build falls back to the fighters' portraits. */
export function sceneSteps(kind: SceneKind, id: string, has: (path: string) => boolean): Step[] {
  const s = STORIES[id];
  const own = (p: string) => (has(p) ? p : undefined);
  if (kind === 'reveal') {
    // Jett's own run meets its own boss, with its own panels (his folder's reveal1/2 belong to everyone else's runs)
    const mine = s?.reveal;
    return (mine ?? BOSS_REVEAL).map((lines, i) => {
      const image = own(mine ? `assets/story/${id}/bossreveal${i + 1}.jpg` : `assets/story/jett/reveal${i + 1}.jpg`);
      return { image, portraits: [mine ? bossOf(id) : JETT.id], lines, low: !!image && !mine };
    });
  }
  if (!s) return [];
  if (kind === 'rival') return [{ portraits: [id, RIVALS[id]], lines: s.rival }];
  const dir = `assets/story/${id}/`;
  if (kind === 'intro') return [{ image: own(dir + 'intro.jpg'), portraits: [id], lines: s.intro }];
  const image = own(dir + 'ending.jpg');
  return [{ image, video: own(dir + 'ending.mp4'), portraits: [id], lines: s.ending, low: !!image && !!s.endingLow }];
}

/** Walks the lines of a scene; `done` runs exactly once, however it ends. */
export class SceneRunner {
  private step = 0;
  private line = -1;
  private over = false;
  constructor(private steps: Step[], private paint: (step: Step, line: Line, first: boolean) => void, private done: () => void) {}
  start() { this.advance(); }
  advance() {
    if (this.over) return;
    this.line++;
    while (this.step < this.steps.length && this.line >= this.steps[this.step].lines.length) { this.step++; this.line = 0; }
    if (this.step >= this.steps.length) { this.skip(); return; }
    try { this.paint(this.steps[this.step], this.steps[this.step].lines[this.line], this.line === 0); } catch { this.skip(); }
  }
  skip() {
    if (this.over) return;
    this.over = true;
    this.done();
  }
}

export function playScene(host: SceneHost, kind: SceneKind, id: string, onDone: () => void) {
  const s = host.show('<div class="st-art"></div><div class="st-text"></div><button class="mini st-skip">SKIP</button><div class="st-tap">TAP ▸</div>', `story story-${kind}`);
  const art = s.querySelector('.st-art') as HTMLElement;
  const text = s.querySelector('.st-text') as HTMLElement;
  let stop = () => {};
  const runner = new SceneRunner(sceneSteps(kind, id, host.has), (step, line, first) => {
    if (first) { stop(); s.classList.toggle('low', !!step.low); stop = paintArt(art, step, !!host.muted?.()); host.sound(kind === 'reveal' ? 'super' : 'confirm'); }
    const who = line.who ? charById(line.who) : null;
    const right = !!who && step.portraits.length > 1 && step.portraits[1] === line.who;
    text.innerHTML = who
      ? `<div class="st-bubble ${right ? 'r' : ''}" style="--cc:${who.colors.primary}"><b>${who.name.split(' ')[0]}</b><p></p></div>`
      : '<div class="st-cap"><p></p></div>';
    text.querySelector('p')!.textContent = line.text;
    art.querySelectorAll('.st-face').forEach((f) => f.classList.toggle('dim', step.portraits.length > 1 && !!line.who && (f as HTMLElement).dataset.id !== line.who));
  }, () => { stop(); host.setInput(null); onDone(); });
  s.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.st-skip')) runner.skip(); else runner.advance(); });
  host.setInput((e) => { if (e.ok) runner.advance(); if (e.back) runner.skip(); });
  runner.start();
}

/** Show a step's picture (or portraits, or video over its still). Returns a stop function. */
function paintArt(art: HTMLElement, step: Step, muted: boolean): () => void {
  art.innerHTML = '';
  if (!step.image && !step.video) {
    art.className = 'st-art faces';
    for (const id of step.portraits) {
      const d = document.createElement('div');
      d.className = 'st-face';
      d.dataset.id = id;
      d.style.setProperty('--cc', charById(id).colors.primary);
      art.appendChild(d);
      void loadCharacterArt(id).then((a) => { if (a.portrait) d.innerHTML = `<img src="${a.portrait}" alt="">`; });
    }
    return () => {};
  }
  art.className = 'st-art panel';
  if (step.image) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = step.image;
    img.onerror = () => img.remove();
    art.appendChild(img);
  }
  if (!step.video) return () => {};
  const v = document.createElement('video');
  Object.assign(v, { src: step.video, playsInline: true, preload: 'auto', controls: false, muted });
  v.setAttribute('playsinline', '');
  // whatever stops it playing, the still underneath carries the ending
  v.onerror = () => v.remove();
  v.onended = () => v.classList.add('ended');
  art.appendChild(v);
  void v.play().catch(() => v.remove());
  return () => { v.pause(); v.remove(); };
}
