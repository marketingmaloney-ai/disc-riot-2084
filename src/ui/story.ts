/** Story scenes (filled in by the story player). */
export type SceneKind = 'intro' | 'rival' | 'reveal' | 'ending';
export interface SceneHost { show: (html: string, cls?: string) => HTMLElement; setInput: (h: ((e: { ok: boolean; back: boolean }) => void) | null) => void; sound: (name: string) => void }
export function playScene(_host: SceneHost, _kind: SceneKind, _id: string, onDone: () => void) { onDone(); }
