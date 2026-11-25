/** Habits that go beyond the numbers; see CpuPlayer. */
export type Habit =
  | 'none' | 'noRepeat' | 'quickRelease' | 'desperate' | 'netRush' | 'sideToSide' | 'tossDeep' | 'mixedBeat' | 'counter' | 'boss';

/** How a fighter likes to play. Difficulty sets skill, style sets habits; multipliers scale the difficulty's own dials. */
export interface CpuStyle {
  home: number; // m from the net where it waits
  follow: number; // how much it shadows the disc sideways while waiting
  dash: number; // x willingness to dash
  supersonic: number; // x chance to try a timed power shot
  block: number; // x chance to pop a shot up for a super
  hold: number; // x time held before throwing
  error: number; // x aim error on returns
  toss: number; // x self-toss share
  curve: number; // x curve share
  lob: number; // x lob share
  angle: number; // share of plain throws aimed at an angle
  habit: Habit;
}

/** The original CPU, before fighters had styles. */
export const NEUTRAL: CpuStyle = {
  home: 5.2, follow: 0.35, dash: 1, supersonic: 1, block: 1, hold: 1, error: 1, toss: 1, curve: 1, lob: 1, angle: 0.6, habit: 'none',
};

const style = (o: Partial<CpuStyle>): CpuStyle => ({ ...NEUTRAL, ...o });

export const STYLES: Record<string, CpuStyle> = {
  // balanced: a bit of everything, never predictable
  vega: style({ habit: 'noRepeat' }),
  // dashes at everything and throws fast
  kaito: style({ dash: 1.6, hold: 0.6, error: 0.88, habit: 'quickRelease' }),
  // gambles on power shots, more so when she's losing
  roxy: style({ supersonic: 1.7, error: 0.92, habit: 'desperate' }),
  // parks at the net and bullies
  brick: style({ home: 2.4, angle: 0.8, lob: 0.5, dash: 0.75, error: 1.06, habit: 'netRush' }),
  // runs you side to side
  nova: style({ follow: 0.6, angle: 0.8, error: 1.2, habit: 'sideToSide' }),
  // slow and heavy, builds supers
  diesel: style({ hold: 1.3, toss: 2.5, dash: 0.7, error: 1.1, habit: 'tossDeep' }),
  // curves, lobs and fakes
  saki: style({ curve: 2, lob: 2, angle: 0.8, error: 0.85, habit: 'mixedBeat' }),
  // sits deep, rarely misses, counters supers
  zara: style({ home: 6.4, error: 0.85, toss: 0.6, habit: 'counter' }),
  // the boss: fast and aggressive, and worse once the rockets are lit
  jett: style({ dash: 1.3, supersonic: 1.4, hold: 0.8, habit: 'boss' }),
};

export const styleFor = (id: string): CpuStyle => STYLES[id] ?? NEUTRAL;
