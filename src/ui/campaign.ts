import { BOSS_LEVEL, bossOf, clears, getRun, LEVELS, opponent, type LadderMove } from '../meta/campaign';
import { BOSS_ID, isUnlocked } from '../meta/store';
import { ARENAS } from '../render/arena';
import { charById, JETT } from '../sim/characters';

/** Progress line for a fighter on the campaign's select screen. */
export function progressLine(id: string): string {
  const run = getRun(id), n = clears(id);
  const bits = [run ? `LEVEL ${run.level} OF ${BOSS_LEVEL}` : n ? '' : 'NEW RUN', n ? `CLEARED x${n}` : ''];
  return bits.filter(Boolean).join(' · ');
}

/** The boss is a ??? until reached; Jett stays one only until he has been beaten once. */
export const bossHidden = (id: string, level: number) => level < BOSS_LEVEL && (id === JETT.id || !isUnlocked(BOSS_ID));

/** The ladder's HTML, top level first. The boss stays a ??? until he is reached (or has been beaten before). */
export function ladderHtml(id: string, thumbs: Record<string, string>): string {
  const run = getRun(id)!;
  const rows = LEVELS.map((l, i) => {
    const n = i + 1;
    const foe = n === BOSS_LEVEL ? bossOf(id) : run.order[i];
    const hidden = n === BOSS_LEVEL && bossHidden(id, run.level);
    const state = n === run.level ? 'now' : n < run.level ? 'done' : 'next';
    const tag = n === BOSS_LEVEL ? 'BOSS' : n === BOSS_LEVEL - 1 ? 'RIVAL' : l.band.toUpperCase();
    return `<div class="ld-row ${state} ${n === BOSS_LEVEL ? 'boss' : ''}" data-n="${n}"><i>${n}</i><span class="ld-face ${hidden ? 'secret' : ''}">${thumbs[foe] ?? ''}</span><b>${hidden ? '???' : charById(foe).name.split(' ')[0]}</b><em>${state === 'done' ? 'BEATEN' : tag}</em></div>`;
  });
  return rows.reverse().join('');
}

/** The next match, for the card beside the ladder. */
export function nextMatch(id: string) {
  const run = getRun(id)!;
  const level = LEVELS[run.level - 1];
  const foe = opponent(run, id);
  return { level: run.level, foe, foeName: charById(foe).name, tagline: charById(foe).tagline, arena: level.arena, arenaName: ARENAS[level.arena].name };
}

/** The headline and line for the results screen. */
export function resultLines(mv: LadderMove, won: boolean, id = ''): { head: string; sub: string } {
  if (mv.cleared) return { head: 'CAMPAIGN CLEARED', sub: `${charById(bossOf(id)).name} IS BEATEN` };
  if (won) return { head: 'MOVING UP', sub: mv.to === BOSS_LEVEL ? 'THE BOSS IS NEXT' : `LEVEL ${mv.to} IS NEXT` };
  return mv.to < mv.from ? { head: 'DOWN A LEVEL', sub: `BACK TO LEVEL ${mv.to}` } : { head: 'TRY AGAIN', sub: 'STILL ON LEVEL 1' };
}
