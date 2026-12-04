import type { Difficulty } from '../ai/cpu';
import { CHARACTERS, JETT } from '../sim/characters';

/** Campaign ladder: seven fighters, then the boss. Lose and you drop a level. Pure rules and saves; no DOM. */
export const RIVALS: Record<string, string> = {
  vega: 'roxy', roxy: 'vega', kaito: 'nova', nova: 'kaito', brick: 'diesel', diesel: 'brick', saki: 'zara', zara: 'saki',
  jett: 'nova', // her crew's thrusters are on his board
};
/** Who waits at the top: Jett, except in his own run, where it's Zara (the only one who ever took a set off him). */
export const bossOf = (id: string): string => (id === JETT.id ? 'zara' : JETT.id);
/** Everyone a run can meet before the boss. */
const pool = (id: string) => CHARACTERS.map((c) => c.id).filter((c) => c !== id && c !== bossOf(id));

export interface Level {
  diff: Difficulty;
  band: 'easy' | 'normal' | 'hard'; // what a win counts as for achievements
  opp: number; // the opponent's upgrade level in every stat
  arena: number; // index into ARENAS
}
const lv = (reaction: number, error: number, supersonic: number, dash: number, variety: number, holdMin: number, holdMax: number, opp: number, band: Level['band'], arena: number): Level =>
  ({ diff: { reaction, error, supersonic, dash, variety, holdMin, holdMax }, opp, band, arena });
// EASY at level 1 to a bit past halfway to NORMAL at the boss, set from a real play-test (BALANCE.md); level 7's court is hard on its own
export const LEVELS: Level[] = [
  lv(20, 0.95, 0, 0.12, 0.15, 18, 44, 0, 'easy', 0),
  lv(19, 0.89, 0.018, 0.19, 0.192, 17, 42, 0, 'easy', 1),
  lv(18, 0.865, 0.026, 0.219, 0.209, 16, 41, 0, 'normal', 2),
  lv(17, 0.79, 0.048, 0.306, 0.262, 14, 38, 0, 'normal', 3),
  lv(16, 0.74, 0.063, 0.364, 0.297, 13, 36, 0, 'normal', 0),
  lv(15, 0.7, 0.075, 0.41, 0.325, 12, 35, 0, 'hard', 1),
  lv(15, 0.72, 0.069, 0.387, 0.311, 12, 36, 0, 'hard', 2),
  lv(14, 0.65, 0.09, 0.468, 0.36, 11, 33, 0, 'hard', 3),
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
  const want = pool(id).sort().join();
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
  for (const c of [...CHARACTERS, JETT]) {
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
  const six = pool(id).filter((c) => c !== RIVALS[id]);
  for (let i = six.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [six[i], six[j]] = [six[j], six[i]]; }
  const run: Run = { order: [...six, RIVALS[id]], level: 1, seen: [], losses: 0, matches: 0 };
  load().runs[id] = run;
  save();
  return run;
}

export const opponent = (run: Run, id: string): string => (run.level >= BOSS_LEVEL ? bossOf(id) : run.order[run.level - 1]);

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
