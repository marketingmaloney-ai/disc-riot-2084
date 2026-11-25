import type { Difficulty } from '../ai/cpu';
import { CHARACTERS, JETT } from '../sim/characters';

/** Campaign ladder: seven fighters, then Jett. Lose and you drop a level. Pure rules and saves; no DOM. */
export const RIVALS: Record<string, string> = {
  vega: 'roxy', roxy: 'vega', kaito: 'nova', nova: 'kaito', brick: 'diesel', diesel: 'brick', saki: 'zara', zara: 'saki',
};

export interface Level {
  diff: Difficulty;
  band: 'easy' | 'normal' | 'hard'; // what a win counts as for achievements
  opp: number; // the opponent's upgrade level in every stat
  arena: number; // index into ARENAS
}
const lv = (reaction: number, error: number, supersonic: number, dash: number, variety: number, holdMin: number, holdMax: number, opp: number, band: Level['band'], arena: number): Level =>
  ({ diff: { reaction, error, supersonic, dash, variety, holdMin, holdMax }, opp, band, arena });
export const LEVELS: Level[] = [
lv(20, 0.95, 0, 0.12, 0.15, 18, 44, 0, 'easy', 0),
  lv(16, 0.75, 0.05, 0.3, 0.25, 14, 36, 0, 'easy', 1),
  lv(12, 0.55, 0.1, 0.55, 0.4, 9, 30, 0, 'normal', 2),
  lv(10, 0.46, 0.15, 0.7, 0.5, 6, 26, 1, 'normal', 3),
  lv(9, 0.41, 0.2, 0.75, 0.5, 5, 24, 1, 'normal', 0),
  lv(9, 0.37, 0.24, 0.85, 0.55, 5, 22, 2, 'hard', 1),
  lv(8, 0.35, 0.28, 0.9, 0.6, 4, 20, 2, 'hard', 2),
  lv(8, 0.335, 0.3, 0.95, 0.65, 4, 20, 0, 'hard', 3),
];
export const BOSS_LEVEL = LEVELS.length;

export interface Run {
  order: string[]; // levels 1-7; the rival is last
  level: number; // 1-8
  seen: string[]; // story scenes already played this run
  losses: number;
  matches: number;
}
interface Save { version: 1; runs: Record<string, Run>; clears: Record<string, number>; best: Record<string, number> }

const KEY = 'discriot2084.campaign.v1';
let cache: Save | null = null;
/** Tests: forget the in-memory copy, as a page reload would. */
export const resetCache = () => { cache = null; };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);

/** A saved run, or null when it can't be trusted (hand-edited, from another version, cut off). */
function readRun(id: string, v: unknown): Run | null {
  if (!isObj(v) || !Array.isArray(v.order)) return null;
  const want = CHARACTERS.map((c) => c.id).filter((c) => c !== id).sort().join();
  if ([...v.order].sort().join() !== want || v.order[6] !== RIVALS[id]) return null;
  const level = count(v.level);
  if (level < 1 || level > BOSS_LEVEL) return null;
  return { order: v.order as string[], level, seen: Array.isArray(v.seen) ? v.seen.filter((s) => typeof s === 'string') : [], losses: count(v.losses), matches: count(v.matches) };
}

function load(): Save {
  if (cache) return cache;
  cache = { version: 1, runs: {}, clears: {}, best: {} };
  let raw: unknown = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* blocked storage or a broken save: start fresh */ }
  if (!isObj(raw)) return cache;
  for (const c of CHARACTERS) {
    const run = isObj(raw.runs) ? readRun(c.id, raw.runs[c.id]) : null;
    if (run) cache.runs[c.id] = run;
    if (isObj(raw.clears) && count(raw.clears[c.id])) cache.clears[c.id] = count(raw.clears[c.id]);
    if (isObj(raw.best) && count(raw.best[c.id])) cache.best[c.id] = count(raw.best[c.id]);
  }
  return cache;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* blocked storage: this session only */ }
}

export const getRun = (id: string): Run | null => load().runs[id] ?? null;
export const clears = (id: string): number => load().clears[id] ?? 0;
export const best = (id: string): number => load().best[id] ?? 0;

/** Begin a run (replacing any in progress): the six others shuffled, then the rival. */
export function startRun(id: string, rand: () => number = Math.random): Run {
  const six = CHARACTERS.map((c) => c.id).filter((c) => c !== id && c !== RIVALS[id]);
  for (let i = six.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [six[i], six[j]] = [six[j], six[i]]; }
  const run: Run = { order: [...six, RIVALS[id]], level: 1, seen: [], losses: 0, matches: 0 };
  load().runs[id] = run;
  save();
  return run;
}

export const opponent = (run: Run): string => (run.level >= BOSS_LEVEL ? JETT.id : run.order[run.level - 1]);

export interface LadderMove { from: number; to: number; cleared: boolean; firstClear: boolean }

/** A campaign match ended (or was quit, which is a loss): move on the ladder. */
export function recordResult(id: string, won: boolean): LadderMove {
  const s = load();
  const run = s.runs[id];
  if (!run) return { from: 1, to: 1, cleared: false, firstClear: false };
  const from = run.level;
  run.matches++;
  if (won && from === BOSS_LEVEL) {
    const firstClear = Object.keys(s.clears).length === 0;
    s.clears[id] = clears(id) + 1;
    s.best[id] = best(id) ? Math.min(best(id), run.matches) : run.matches;
    delete s.runs[id];
    save();
    return { from, to: from, cleared: true, firstClear };
  }
  if (!won) run.losses++;
  run.level = won ? from + 1 : Math.max(1, from - 1);
  save();
  return { from, to: run.level, cleared: false, firstClear: false };
}

export function markSeen(id: string, scene: string) {
  const run = getRun(id);
  if (!run || run.seen.includes(scene)) return;
  run.seen.push(scene);
  save();
}
