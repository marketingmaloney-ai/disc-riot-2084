import './ui/styles.css';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/russo-one';
import '@fontsource/monoton';
import { DT } from './sim/constants';
import { CHARACTERS, charById, superNames } from './sim/characters';
import { createGame, step } from './sim/game';
import { courtRules } from './sim/courts';
import type { GameState, InputFrame } from './sim/types';
import { GameRenderer } from './render/scene';
import { ARENAS } from './render/arena';
import { frameDataURL, loadCharacterArt, uiImageURL } from './render/characterArt';
import { winQuote } from './ui/victory';
import {
  buy, earnUnlock, fighterProduct, initStore, isLockedFighter, isUnlocked, LOCKED_FIGHTERS, priceOf, restorePurchases,
  ROSTER_PRODUCT, storeAvailable, unlockedBy, allUnlocked, BOSS_ID, playable, rivalPool, earnBoss,
} from './meta/store';
import { CpuPlayer, DIFFICULTIES } from './ai/cpu';
import { BOSS_LEVEL, bossOf, getRun, LEVELS, markSeen, opponent, recordResult, startRun, type LadderMove } from './meta/campaign';
import { bossHidden, ladderHtml, nextMatch, progressLine, resultLines } from './ui/campaign';
import { assetList } from './render/assets';
import { playScene, type SceneKind } from './ui/story';
import {
  connectedPads, endTick, GamepadSource, KeyboardSource, MenuInput, MergedSource,
  P1_KEYS, P2_KEYS, SOLO_KEYS, type InputSource,
} from './input/input';
import { isTouchDevice, TouchSource } from './input/touch';
import { audio } from './audio/audio';
import { Hud } from './ui/hud';
import { MatchTracker } from './meta/tracker';
import type { Achievement } from './meta/achievements';
import { charProfile, freePoints, totalLevel } from './meta/progress';
import { upgradeScreen } from './ui/upgrades';
import { Hype } from './ui/hype';
import { fullscreenOn, fullscreenSupported, homeScreenHint, isIphone, isStandalone, setupFullscreen, toggleFullscreen } from './ui/fullscreen';
import { setupOrientation, toApp } from './ui/orient';
import * as SC from './sim/constants';
import { RollbackSession, type NetMsg } from './net/rollback';
import { cleanCode, newRoomCode, RoomLink, type Msg } from './net/online';

type Controller = { kind: 'human'; src: InputSource } | { kind: 'cpu'; ai: CpuPlayer };

const stage = document.getElementById('stage')!;
const screens = document.getElementById('screens')!;
const hudEl = document.getElementById('hud')!;
const renderer = new GameRenderer(stage);
const hud = new Hud(hudEl);
const menuInput = new MenuInput();
const touch = isTouchDevice() ? new TouchSource(document.getElementById('app')!) : null;
touch?.setVisible(false);
// shared-screen 2P: Player 2's controls on the right half (made on first use)
let touch2: TouchSource | null = null;
let shareScreen = false;

let game: GameState;
let controllers: [Controller, Controller];
let demo = true;
let paused = false;
let acc = 0;
let difficulty: keyof typeof DIFFICULTIES = 'normal';
let mode: '1p' | '2p' | 'online' = '1p';
let picks: [string, string] = ['vega', 'kaito'];
let arenaIdx = 0;
let onMenuInput: ((e: ReturnType<MenuInput['poll']>) => void) | null = null;

// ---------------------------------------------------------------- game setup
let tracker: MatchTracker | null = null;
let newAchievements: Achievement[] = [];

let loading = 0; // startMatch calls still loading art
let touchWanted = false; // this match is played with the on-screen controls
let touchShown = false;

// online versus: the room link, this match's rollback session, and lobby state
let link: RoomLink | null = null;
let session: RollbackSession | null = null;
let netBuffer: NetMsg[] = []; // match messages that arrive while this phone is still loading the arena
let remotePick: string | null = null;
let peerHasJett = false; // the other phone's build knows Jett (older builds would never start the match)
let waitingToGo = false; // host: arena chosen, waiting for the opponent's fighter
let votes = { me: false, them: false }; // rematch
let resultsShown = false;
let challenge: string | null = null; // VS CPU: the locked fighter to beat on HARD (picked from the select screen)
// campaign: whose run is being played, and how the last match moved it (recorded the moment the match ends)
let campaign: { id: string } | null = null;
let campaignPick = false; // the select screen is choosing a campaign fighter
let campaignMove: LadderMove | null = null;
let campaignBossNew = false; // this clear unlocked Jett
/** A campaign match is on the court and undecided: leaving it counts as a loss. */
const campaignLive = () => !!campaign && !demo && !campaignMove && !!game && game.phase !== 'matchEnd';
const hype = new Hype();
let timeScale = 1; // < 1 during a slow-motion finish
let slowUntil = 0;
let matchGen = 0; // online: counts matches in this room, so a finished match's late messages are ignored
const waitEl = document.createElement('div');
waitEl.className = 'net-wait hidden';
waitEl.textContent = 'WAITING FOR OPPONENT…';
document.getElementById('app')!.appendChild(waitEl);

async function startMatch(p1: string, p2: string, arena: number, ctrls: [Controller, Controller], isDemo: boolean) {
  // a newer startMatch began while this one was loading: drop this one entirely
  loading++;
  const current = await renderer.setup(ARENAS[arena], p1, p2).finally(() => loading--);
  if (!current) return;
  demo = isDemo;
  paused = false;
  controllers = ctrls;
  // Upgrades apply only to the human in VS CPU; 2P versus stays on base stats.
  const upgraded = !isDemo && mode === '1p';
  audio.setCharacters([p1, p2]);
  const online = !isDemo && mode === 'online' && !!link;
  audio.setHuman(!isDemo && mode === '1p' ? 0 : online ? link!.idx : -1);
  const run = !isDemo && campaign ? getRun(campaign.id) : null;
  const lvl = run ? LEVELS[run.level - 1] : null;
  const opp = lvl?.opp ?? 0;
  campaignMove = null;
  campaignBossNew = false;
  game = createGame(p1, p2, courtRules(ARENAS[arena].id), upgraded ? [charProfile(p1).levels, { speed: opp, power: opp, technique: opp, reflex: opp }] : [], [ctrls[0].kind === 'human', ctrls[1].kind === 'human'], !!run && run.level === BOSS_LEVEL);
  tracker = upgraded ? new MatchTracker(0, p1, p2, ARENAS[arena].id, lvl?.band ?? difficulty) : null;
  newAchievements = [];
  acc = 0;
  const gen = matchGen;
  hype.reset();
  timeScale = 1;
  session = online ? new RollbackSession(game, link!.idx, (m) => link?.send({ ...m, g: gen })) : null;
  resultsShown = false;
  if (session) { for (const m of netBuffer) session.receive(m); }
  netBuffer = [];
  if (!isDemo) {
    const lbl = (c: Controller, i: number) =>
      c.kind === 'cpu' ? (run ? (run.level === BOSS_LEVEL ? 'THE BOSS' : `LEVEL ${run.level}`) : `CPU · ${difficulty.toUpperCase()}`) : online ? (i === link!.idx ? 'YOU' : 'RIVAL · ONLINE') : `PLAYER ${i + 1}`;
    hud.setup(game, [lbl(ctrls[0], 0), lbl(ctrls[1], 1)]);
    hudEl.classList.remove('hidden');
    touchWanted = ctrls[0].kind === 'human' && ctrls[0].src instanceof MergedSource;
    audio.startMusic(arena); // each arena has its own track
    audio.announceRound(game); // the opening serve is queued before the loop sees events
  } else {
    hudEl.classList.add('hidden');
    touchWanted = false;
  }
}

function startDemo() {
  const pool = rivalPool();
  const a = Math.floor(Math.random() * pool.length);
  const b = (a + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
  return startMatch(pool[a], pool[b], Math.floor(Math.random() * ARENAS.length), [
    { kind: 'cpu', ai: new CpuPlayer(0, DIFFICULTIES.hard, 11) },
    { kind: 'cpu', ai: new CpuPlayer(1, DIFFICULTIES.hard, 29) },
  ], true);
}

function humanSources(): [InputSource, InputSource] {
  const pads = connectedPads();
  if (mode !== '2p') {
    const srcs: InputSource[] = [new KeyboardSource(SOLO_KEYS), ...pads.map((i) => new GamepadSource(i))];
    if (touch) srcs.push(touch);
    return [new MergedSource(srcs), new KeyboardSource(P2_KEYS)];
  }
  if (shareScreen && touch) {
    if (!touch2) { touch2 = new TouchSource(document.getElementById('app')!, 'r'); touch2.setVisible(false); }
    return [new MergedSource([new KeyboardSource(P1_KEYS), touch]), new MergedSource([new KeyboardSource(P2_KEYS), touch2])];
  }
  if (pads.length >= 2) {
    return [new MergedSource([new KeyboardSource(P1_KEYS), new GamepadSource(pads[0])]), new MergedSource([new KeyboardSource(P2_KEYS), new GamepadSource(pads[1])])];
  }
  if (pads.length === 1) {
    return [new MergedSource([new KeyboardSource(P1_KEYS), ...(touch ? [touch] : [])]), new MergedSource([new KeyboardSource(P2_KEYS), new GamepadSource(pads[0])])];
  }
  return [new MergedSource([new KeyboardSource(P1_KEYS), ...(touch ? [touch] : [])]), new KeyboardSource(P2_KEYS)];
}

function beginVersus() {
  const [s1, s2] = humanSources();
  if (mode === 'online') {
    // the opponent's input comes over the network; both slots just need a valid controller
    clearScreens();
    void startMatch(picks[0], picks[1], arenaIdx, [{ kind: 'human', src: s1 }, { kind: 'human', src: s1 }], false);
    return;
  }
  // dev play-testing: &auto=1 hands Player 1 to a hard CPU (the match still runs as a real VS CPU game)
  const auto = import.meta.env.DEV && new URLSearchParams(location.search).has('auto');
  const run = campaign ? getRun(campaign.id) : null;
  const cpuDiff = run ? LEVELS[run.level - 1].diff : DIFFICULTIES[difficulty];
  const ctrls: [Controller, Controller] = [
    auto ? { kind: 'cpu', ai: new CpuPlayer(0, DIFFICULTIES.hard, 77) } : { kind: 'human', src: s1 },
    mode === '1p' ? { kind: 'cpu', ai: new CpuPlayer(1, cpuDiff, (Math.random() * 1e9) | 0) } : { kind: 'human', src: s2 },
  ];
  clearScreens();
  void startMatch(picks[0], picks[1], arenaIdx, ctrls, false);
}

// ---------------------------------------------------------------- main loop
function tick() {
  if (session) {
    const src = (controllers[session.me] as { src: InputSource }).src;
    const ev = session.tick(() => src.poll());
    endTick();
    game = session.game; // a rollback swaps in a re-simulated state object
    if (ev?.length) {
      renderer.handleEvents(ev, game);
      audio.handleEvents(ev, game);
      hud.events(ev, game);
    }
    if (ev) runHype(ev, false);
    // only once the final frames are confirmed by both sides (a rollback could still undo that last goal)
    if (game.phase === 'matchEnd' && !resultsShown && session.remoteConfirmed >= session.frame - 1) {
      resultsShown = true;
      window.setTimeout(showResults, 1600);
    }
    return;
  }
  const inputs = controllers.map((c) => (c.kind === 'human' ? c.src.poll() : c.ai.think(game))) as [InputFrame, InputFrame];
  endTick();
  step(game, inputs);
  if (!demo) runHype(game.events, true);
  if (game.events.length) {
    renderer.handleEvents(game.events, game);
    if (!demo) {
      audio.handleEvents(game.events, game);
      hud.events(game.events, game);
      const unlocked = tracker?.onEvents(game.events, game);
      if (unlocked) newAchievements = unlocked;
      if (game.events.some((e) => e.type === 'matchEnd')) {
        // the ladder moves now, not on the results screen: closing the app in between must not undo a win
        if (campaign && !campaignMove) settleCampaign(game.matchWinner === 0);
        window.setTimeout(showResults, 1600);
      }
    }
  }
}

/** Hype call-outs: banner line, announcer, and (offline only: online both phones must keep pace) slow motion. */
function runHype(events: typeof game.events, allowSlowmo: boolean) {
  for (const c of hype.update(events, game)) {
    if (c.text) hud.callout(c.text, c.hot, c.low ? 2400 : 1500, c.low);
    if (c.speed) {
      const at = renderer.toScreen(c.speed.x, 3.6, c.speed.z);
      hud.speedTag(c.speed.kmh, at.x, at.y, c.speed.kmh >= hype.stats.fastest.kmh && c.speed.kmh >= 220);
    }
    if (c.vo) audio.callout(c.vo, c.voDelay ?? 0);
    if (c.slowmo && allowSlowmo) {
      timeScale = 0.25;
      slowUntil = performance.now() + 1300;
      renderer.finisher();
    }
  }
  hud.rally(hype.rally);
}

let last = performance.now();
let pausePrev = false;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  let edge = menuInput.poll();
  if (onMenuInput) onMenuInput(edge);
  for (let n = 0; n < 8 && menuInput.hasQueued(); n++) {
    edge = menuInput.poll();
    if (onMenuInput) onMenuInput(edge);
  }

  // pause toggle (Esc / Start)
  const padStart = (navigator.getGamepads?.() ?? []).some((p) => p?.buttons[9]?.pressed);
  const escNow = padStart || escDown;
  if (!demo && game && game.phase !== 'matchEnd' && escNow && !pausePrev) togglePause();
  pausePrev = escNow;

  if (game) {
    if (!paused) {
      if (timeScale < 1 && performance.now() > slowUntil) timeScale = Math.min(1, timeScale + dt * 3); // ease back to speed
      acc += dt * timeScale;
      while (acc >= DT) { tick(); acc -= DT; }
    } else {
      endTick();
    }
    if (!demo) hud.update(game);
    // touch pause button: only during a real match, not over menus, the results or the attract demo
    pauseBtn?.classList.toggle('hidden', demo || game.phase === 'matchEnd' || (screens.childElementCount > 0 && !paused));
    // joystick + A/B only while actually playing: over the pause menu or results they swallow the menu taps
    const tv = touchWanted && !demo && !paused && game.phase !== 'matchEnd' && screens.childElementCount === 0;
    if (tv !== touchShown) {
      touchShown = tv;
      touch?.setHalf(tv && shareScreen && mode === '2p' ? 'l' : null);
      touch?.setVisible(tv);
      touch2?.setVisible(tv && shareScreen && mode === '2p');
    }
    waitEl.classList.toggle('hidden', !(session && session.stalledFor > 20 && game.phase !== 'matchEnd'));
    renderer.render(game, paused ? 1 : acc / DT, paused ? 0 : dt);
    if (demo && game.phase === 'matchEnd' && !loading) void startDemo(); // once, not every frame while it loads
  }
}
let escDown = false;
window.addEventListener('keydown', (e) => { if (e.code === 'Escape' || e.code === 'KeyP') escDown = true; });
window.addEventListener('keyup', (e) => { if (e.code === 'Escape' || e.code === 'KeyP') escDown = false; });

// ---------------------------------------------------------------- screens
function clearScreens() {
  screens.innerHTML = '';
  onMenuInput = null;
  setBack(null);
}

// On-screen BACK for touch (keyboard/pad already have Esc / Ⓑ): shown whenever the screen has somewhere to go back to.
const backBtn = document.createElement('button');
backBtn.className = 'back-btn hidden';
backBtn.textContent = '‹ BACK';
let onBack: (() => void) | null = null;
backBtn.addEventListener('click', () => { if (onBack) { audio.play('back'); onBack(); } });
document.getElementById('app')!.appendChild(backBtn);
function setBack(fn: (() => void) | null) {
  onBack = fn;
  backBtn.classList.toggle('hidden', !fn);
}

// Launched from the 3D store's arcade cabinet (?return=<url>): menus offer a way back. Everyone else never sees it.
const storeUrl = ((): string | null => {
  try {
    const raw = new URLSearchParams(location.search).get('return');
    const u = raw ? new URL(raw) : null;
    return u && (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
  } catch {
    return null; // malformed return param
  }
})();
function returnToStore() {
  if (campaignLive()) { confirmQuit(() => { if (storeUrl) location.href = storeUrl; }); return; }
  audio.play('back');
  if (storeUrl) location.href = storeUrl;
}
// full screen on/off, where the browser can do it (not from the Home Screen icon, which already is)
const fullItem = (after: () => void) => (fullscreenSupported() && !isStandalone() ? [{ label: fullscreenOn() ? 'EXIT FULL SCREEN' : 'FULL SCREEN', action: () => { toggleFullscreen(); after(); } }] : []);
const storeItem = () => (storeUrl ? [{ label: '← BACK TO 3D STORE', action: () => returnToStore() }] : []);

function openUpgrades(back: () => void, startChar?: string) {
  upgradeScreen(show, clearScreens, (h) => (onMenuInput = h), cardVisual, back, startChar);
  setBack(back);
}

function show(html: string, cls = '') {
  clearScreens();
  const s = document.createElement('div');
  s.className = 'screen ' + cls;
  s.innerHTML = html;
  screens.appendChild(s);
  return s;
}

/** Vertical button menu with keyboard/pad/touch navigation. */
function menu(el: HTMLElement, items: { label: string; action: () => void }[], back?: () => void) {
  const box = document.createElement('div');
  box.className = 'menu';
  let sel = 0;
  const btns = items.map((it, i) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = it.label;
    b.addEventListener('pointerenter', () => { sel = i; paint(); });
    b.addEventListener('click', () => { audio.unlock(); audio.play('confirm'); it.action(); });
    box.appendChild(b);
    return b;
  });
  const paint = () => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
  paint();
  el.appendChild(box);
  onMenuInput = (e) => {
    if (e.u) { sel = (sel + items.length - 1) % items.length; audio.play('menu'); paint(); }
    if (e.d) { sel = (sel + 1) % items.length; audio.play('menu'); paint(); }
    if (e.ok) { audio.unlock(); audio.play('confirm'); items[sel].action(); }
    if (e.back && back) { audio.play('back'); back(); }
  };
  if (back) setBack(back);
}

function titleScreen() {
  campaign = null;
  hudEl.classList.add('hidden');
  audio.startTitleMusic();
  const s = show(`
    <div class="logo"><div class="l1">DISC RIOT</div><div class="l2">2084</div></div>
    <div class="sub blink">PRESS START</div>
    ${homeScreenHint({ iphone: isIphone(), standalone: isStandalone() }) ? '<div class="fs-hint">FOR FULL SCREEN: TAP SHARE, THEN <b>ADD TO HOME SCREEN</b></div>' : ''}
    <div class="art-badge"></div>`, 'clear');
  const go = () => { audio.unlock(); audio.play('confirm'); modeScreen(); };
  s.addEventListener('click', go);
  onMenuInput = (e) => { if (e.ok) go(); };
  void refreshArtBadge(s.querySelector('.art-badge')!);
}

async function refreshArtBadge(el: HTMLElement) {
  const arts = await Promise.all(CHARACTERS.map((c) => loadCharacterArt(c.id)));
  const n = arts.filter((a) => a.generated).length;
  el.textContent = n === CHARACTERS.length ? '' : `PROTOTYPE · ${n}/${CHARACTERS.length} FINAL CHARACTER ART LOADED`;
}

function modeScreen() {
  challenge = null;
  campaign = null;
  campaignPick = false;
  const s = show(`<div class="title-h">SELECT MODE</div>`, 'modes');
  menu(s, [
    { label: 'CAMPAIGN', action: () => campaignSelect() },
    { label: 'VS CPU', action: () => { mode = '1p'; difficultyScreen(); } },
    { label: '2 PLAYER VERSUS', action: () => { mode = '2p'; shareScreen = false; if (touch) twoPlayerScreen(); else void charSelect(); } },
    { label: 'ONLINE VERSUS', action: () => onlineScreen() },
    { label: 'FIGHTER UPGRADES', action: () => openUpgrades(modeScreen) },
    { label: allUnlocked() ? 'FIGHTERS · ALL UNLOCKED' : 'UNLOCK FIGHTERS', action: () => void unlockScreen() },
    { label: 'HOW TO PLAY', action: () => howTo() },
    { label: 'CREDITS', action: () => void creditsScreen() },
    ...fullItem(() => window.setTimeout(modeScreen, 250)),
    ...storeItem(),
  ], titleScreen);
  s.insertAdjacentHTML('beforeend', `<div class="hint">↑↓ / D-PAD · ENTER / Ⓐ TO SELECT · ESC / Ⓑ BACK</div>`);
}

/** 2P on a touch device: both players share the screen, or Player 2 uses a controller. */
function twoPlayerScreen() {
  const s = show(`<div class="title-h">2 PLAYER VERSUS</div>`);
  menu(s, [
    { label: 'SHARE THIS SCREEN', action: () => { shareScreen = true; void charSelect(); } },
    { label: 'USE A CONTROLLER', action: () => { shareScreen = false; controllerScreen(); } },
  ], modeScreen);
  s.insertAdjacentHTML('beforeend', `<div class="hint">SHARE: EACH PLAYER GETS A STICK AND A / B ON THEIR SIDE · BEST ON A TABLET</div>`);
}

/**
 * 2P on a touch device: the touch controls only ever drive Player 1, so Player 2 needs a controller. A web page
 * can't pair Bluetooth (that happens in the phone's settings) and the browser only exposes a controller after a
 * button press on it, so this screen walks through both steps and shows live whether the game can see it.
 * humanSources() gives one connected controller to Player 2; with two, each player gets their own.
 */
function controllerScreen() {
  const s = show(`
    <div class="title-h">CONNECT CONTROLLER</div>
    <div class="pad-steps">
      <div><b>1</b><span>PUT YOUR CONTROLLER IN PAIRING MODE<small>HOLD ITS BLUETOOTH / SHARE BUTTON UNTIL THE LIGHT FLASHES</small></span></div>
      <div><b>2</b><span>PAIR IT IN YOUR PHONE'S SETTINGS › BLUETOOTH<small>TAP IT UNDER "OTHER DEVICES", THEN COME BACK HERE</small></span></div>
      <div><b>3</b><span>PRESS ANY BUTTON ON THE CONTROLLER<small>THE GAME CAN'T SEE IT UNTIL YOU DO</small></span></div>
    </div>
    <div class="pad-status"></div>`);
  const status = s.querySelector('.pad-status') as HTMLElement;
  menu(s, [{ label: 'CONTINUE', action: () => void charSelect() }], modeScreen);
  const cont = s.querySelector('.menu .btn') as HTMLElement;
  // The press that wakes a controller must not also "confirm" CONTINUE: ignore confirm briefly after it connects.
  // Checked here, every frame, right before the press is read (a slower timer lets the same press through).
  let lock = 0, lastN = connectedPads().length;
  const inner = onMenuInput!;
  onMenuInput = (e) => {
    const n = connectedPads().length;
    if (n > lastN) lock = performance.now() + 900;
    lastN = n;
    inner(performance.now() < lock ? { ...e, ok: false } : e);
  };
  // A controller reports its own name, so it's escaped before going into HTML.
  const padName = (p: Gamepad) => (p.id.replace(/\s*\(.*$/, '').trim() || 'CONTROLLER').toUpperCase().slice(0, 34)
    .replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  let seenN = connectedPads().length, lastHtml = '';
  const paint = () => {
    const all = navigator.getGamepads?.() ?? [];
    const live = connectedPads().map((i) => all[i]!).filter(Boolean);
    if (live.length > seenN) audio.play('charge');
    seenN = live.length;
    const hit = live.some((p) => p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.5));
    const html = live.length === 0
      ? `<div class="pad-l blink">WAITING FOR A CONTROLLER…</div><div class="pad-s">NO CONTROLLER? PLAYER 2 CAN PLAY ON A KEYBOARD INSTEAD</div>`
      : live.length === 1
        ? `<div class="pad-l">✓ ${padName(live[0])}</div><div class="pad-s">PLAYER 2 PLAYS WITH THIS CONTROLLER · PLAYER 1 KEEPS THE TOUCH CONTROLS</div>`
        : `<div class="pad-l">✓ ${live.length} CONTROLLERS CONNECTED</div><div class="pad-s">ONE PER PLAYER · TOUCH CONTROLS OFF</div>`;
    status.className = 'pad-status' + (live.length ? ' ok' : '') + (hit ? ' hit' : '');
    if (html !== lastHtml) { status.innerHTML = html; lastHtml = html; }
    cont.textContent = live.length ? 'CONTINUE' : 'CONTINUE WITHOUT CONTROLLER';
  };
  const timer = window.setInterval(() => { if (!s.isConnected) window.clearInterval(timer); else paint(); }, 100);
  paint();
}

function difficultyScreen() {
  const s = show(`<div class="title-h">CPU LEVEL</div>`);
  menu(s, (['easy', 'normal', 'hard'] as const).map((d) => ({ label: d.toUpperCase(), action: () => { difficulty = d; charSelect(); } })), modeScreen);
}

function howTo() {
  const s = show(`
    <div class="title-h">HOW TO PLAY</div>
    <div class="controls-help">
      <b>MOVE</b><span>WASD / ARROWS · LEFT STICK / D-PAD · TOUCH LEFT SIDE</span>
      <b>A · THROW / DASH</b><span>J / SPACE · Ⓐ   (2P: J  vs  .)</span>
      <b>B · LOB / BLOCK</b><span>K · Ⓑ   (2P: K  vs  /)</span>
      <b>ANGLE SHOT</b><span>HOLD ↑ OR ↓ + A</span>
      <b>CURVE SHOT</b><span>↓ THEN → (TOWARD FOE) + A — QUARTER CIRCLE</span>
      <b>POWER SHOT</b><span>TAP A JUST BEFORE OR RIGHT AS YOU CATCH · EASIER WHEN YOU'RE BEHIND</span>
      <b>REVERSAL</b><span>TAP A JUST BEFORE A SUPER HITS YOU TO FIRE YOUR OWN SUPER BACK</span>
      <b>LOB</b><span>B WHILE HOLDING — WAIT LONGER TO DROP IT SHORTER</span>
      <b>SUPER</b><span>B JUST BEFORE A DISC HITS YOU TO POP IT UP, OR ← + B TO TOSS. STAND ON THE RING TO CHARGE, THEN THROW!</span>
      <b>SCORE</b><span>GOAL ZONES 3 / 5 PTS (EACH ARENA HAS ITS OWN LAYOUT) · DROPPED DISC = 2 PTS · 30 S SETS · TIED SET COUNTS FOR BOTH · 2–2 = SUDDEN DEATH</span>
      <b>BUMPERS</b><span>LASER LAGOON &amp; ORBITAL CABANA: POSTS KICK SHOTS INTO A NEW LANE · SUPERS SMASH THROUGH · LOBS FLY OVER</span>
      <b>UPGRADES</b><span>WIN MATCHES & UNLOCK ACHIEVEMENTS IN VS CPU TO EARN POINTS · SPEND THEM IN FIGHTER UPGRADES</span>
      <b>PAUSE</b><span>ESC / P · START</span>
    </div>`);
  menu(s, [{ label: 'BACK', action: modeScreen }], modeScreen);
}

async function creditsScreen() {
  type Credit = { what: string; title: string; artist: string; license: string; page: string };
  const list: Credit[] = await fetch('assets/credits.json').then((r) => (r.ok ? r.json() : { credits: [] })).then((j) => j.credits).catch(() => []);
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const rows = list.map((c) => `<div class="cr-row"><b>${esc(c.what)}</b><span>"${esc(c.title)}" by ${esc(c.artist)}</span><a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.license)}</a></div>`).join('');
  const s = show(`
    <div class="title-h">CREDITS</div>
    <div class="credits">
      <div class="cr-row"><b>Game</b><span>DISC RIOT 2084 · art generated with Nano Banana &amp; Veo in Google Flow</span></div>
      ${rows || '<div class="cr-row"><span>All music and sound is generated in-game.</span></div>'}
      <div class="cr-note">Music and sounds are Creative Commons works found via Openverse, trimmed and mixed for the game.</div>
    </div>`);
  menu(s, [{ label: 'BACK', action: modeScreen }], modeScreen);
}

async function cardVisual(id: string): Promise<string> {
  const art = await loadCharacterArt(id);
  if (art.portrait) return `<img class="portrait" src="${art.portrait}" alt="">`;
  return `<img src="${frameDataURL(art, 'idle')}" alt="">`;
}

async function charSelect(startId?: string) {
  if (mode === 'online') link?.send({ t: 'hi', jett: true });
  audio.play('choose');
  // Carousel: one fighter at a time, big in the middle with their stats; arrows / swipe / ←→ to browse,
  // faded neighbours peek in at the edges so it's clear there are more.
  const s = show(`<div class="title-h" data-t>SELECT YOUR FIGHTER</div>
    <div class="cs-car">
      <div class="cs-peek l"></div>
      <button class="cs-arrow l" aria-label="Previous">‹</button>
      <div class="cs-main"></div>
      <div class="cs-panel"></div>
      <button class="cs-arrow r" aria-label="Next">›</button>
      <div class="cs-peek r"></div>
    </div>
    <div class="cs-dots"></div>
    <div class="menu cs-go"><button class="btn sel">SELECT</button></div>
    <div class="hint">←→ / SWIPE TO BROWSE · ENTER / Ⓐ SELECT · ESC / Ⓑ BACK</div>`, 'cs-screen');
  const ROSTER = playable(); // the eight, then Jett (his own campaign opens once he's unlocked)
  const visuals = await Promise.all(ROSTER.map((c) => cardVisual(c.id)));
  const n = ROSTER.length;
  const main = s.querySelector('.cs-main') as HTMLElement;
  const panel = s.querySelector('.cs-panel') as HTMLElement;
  const peekL = s.querySelector('.cs-peek.l') as HTMLElement;
  const peekR = s.querySelector('.cs-peek.r') as HTMLElement;
  const dots = s.querySelector('.cs-dots') as HTMLElement;
  const goBtn = s.querySelector('.cs-go .btn') as HTMLElement;
  dots.innerHTML = ROSTER.map(() => '<i></i>').join('');
  const start = startId ? Math.max(0, ROSTER.findIndex((c) => c.id === startId)) : 0;
  let cursor = [start, start === 1 ? 0 : 1];
  let who = 0; // which player is picking
  const title = s.querySelector('[data-t]')!;
  const paint = (dir = 0) => {
    title.textContent = who === 0
      ? (challenge ? `CHALLENGE ${charById(challenge).name.split(' ')[0]} · PICK YOUR FIGHTER` : mode === '2p' ? 'PLAYER 1 · SELECT' : campaignPick ? 'CAMPAIGN · PICK YOUR FIGHTER' : 'SELECT YOUR FIGHTER')
      : 'PLAYER 2 · SELECT';
    const i = cursor[who];
    const ch = ROSTER[i];
    const locked = !isUnlocked(ch.id);
    const secret = locked && ch.id === BOSS_ID; // Jett until you beat him: a silhouette and ???
    const cp = charProfile(ch.id);
    const badge = mode === '1p' ? `<div class="lvl">LV ${totalLevel(cp)}${freePoints(cp) > 0 ? ` <b>+${freePoints(cp)}</b>` : ''}</div>` : '';
    const tag = mode === '2p' ? `<div class="tag ${who ? 't2' : 't1'}">${who ? '2P' : '1P'}</div>` : '';
    main.innerHTML = `<div class="card ${who ? 'p2' : 'p1'} ${locked ? 'locked' : ''} ${secret ? 'secret' : ''} ${dir ? (dir > 0 ? 'in-r' : 'in-l') : ''}" style="--cc:${ch.colors.primary}">${visuals[i]}${locked ? '' : badge}${tag}${locked ? '<div class="lock">LOCKED</div>' : ''}</div>`;
    const peek = (k: number) => (ROSTER[k].id === BOSS_ID && !isUnlocked(BOSS_ID) ? `<div class="secret">${visuals[k]}</div>` : visuals[k]);
    peekL.innerHTML = peek((i + n - 1) % n);
    peekR.innerHTML = peek((i + 1) % n);
    goBtn.textContent = locked ? 'LOCKED' : 'SELECT';
    goBtn.classList.toggle('off', locked);
    // base bar + bonus segment from upgrades (VS CPU only)
    const lv = mode === '1p' && who === 0 ? cp.levels : { speed: 0, power: 0, technique: 0, reflex: 0 };
    // capped at 100%: a near-max stat plus its upgrade bonus overflowed and the bonus wrapped onto the next bar
    const w = (v: number, lo: number, hi: number) => Math.min(100, Math.max(8, Math.round(((v - lo) / (hi - lo)) * 75 + 20)));
    const bar = (v: number, lo: number, hi: number, bonus: number) =>
      `<div class="bar"><i style="width:${w(v, lo, hi)}%"></i>${bonus > 0 ? `<em style="width:${w(v * (1 + bonus), lo, hi) - w(v, lo, hi)}%"></em>` : ''}</div>`;
    panel.innerHTML = secret ? `<div class="cs-name ${who ? 'p2c' : 'p1c'}">???</div><div class="cs-lock"><div class="cs-lock-h">LOCKED</div><div>BEAT THE <b>CAMPAIGN</b> TO UNLOCK</div></div>` : `<div class="cs-name ${who ? 'p2c' : 'p1c'}">${ch.name}</div>
      ${locked ? '' : `<div class="cs-nation">${ch.nation} · ${ch.tagline.toUpperCase()}</div>`}${campaignPick && !locked ? `<div class="cs-prog">${progressLine(ch.id)}</div>` : ''}
      <div class="stats"><span>SPEED</span>${bar(ch.speed, 6, 8.6, SC.ATTR_SPEED * lv.speed)}<span>POWER</span>${bar(ch.power, 20, 26, SC.ATTR_POWER * lv.power)}<span>TECHNIQUE</span>${bar(ch.curve, 0.6, 1.6, SC.ATTR_TECH_CURVE * lv.technique)}<span>REFLEX</span>${bar(ch.reach ?? 1, 0.8, 1.3, SC.ATTR_REFLEX_REACH * lv.reflex)}</div>
      ${locked ? lockBox(ch.id) : `<div class="cs-supers">${superNames(ch).map((nm, k) => `<div><kbd>${['A', '↑↓+A', 'B'][k]}</kbd><b>${nm}</b></div>`).join('')}</div>`}`;
    panel.classList.remove('in'); void panel.offsetWidth; panel.classList.add('in');
    dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i));
  };
  // Locked fighter: how to unlock, a one-tap challenge (VS CPU) and, in the apps, the purchase buttons
  const lockBox = (id: string) => {
    const nm = charById(id).name.split(' ')[0];
    const canChallenge = mode === '1p' && who === 0 && !campaignPick;
    return `<div class="cs-lock"><div class="cs-lock-h">LOCKED</div><div>BEAT ${nm} ON <b>HARD</b> IN VS CPU TO UNLOCK</div>
      <div class="cs-lock-btns">
        ${canChallenge ? `<button class="mini hot" data-act="challenge">CHALLENGE ${nm}</button>` : ''}
        ${storeAvailable() ? `<button class="mini" data-act="buy">UNLOCK · ${priceOf(fighterProduct(id))}</button><button class="mini" data-act="roster">ALL 4 · ${priceOf(ROSTER_PRODUCT)}</button>` : ''}
      </div>${storeAvailable() ? '' : '<div class="cs-web">OR UNLOCK INSTANTLY IN THE IPHONE / ANDROID APP</div>'}</div>`;
  };
  panel.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest('button')?.dataset.act;
    const id = ROSTER[cursor[who]].id;
    if (act === 'challenge') {
      audio.play('confirm');
      challenge = id;
      difficulty = 'hard';
      cursor[0] = ROSTER.findIndex((c) => isUnlocked(c.id)); // now pick who to fight with
      paint();
    } else if (act === 'buy' || act === 'roster') {
      void (async () => {
        const r = await buy(act === 'roster' ? ROSTER_PRODUCT : fighterProduct(id));
        if (r === 'bought') { audio.play('super'); paint(); }
        else if (r === 'error') panel.querySelector('.cs-lock-btns')?.insertAdjacentHTML('afterend', '<div class="cs-web">THE STORE ISN\'T REACHABLE RIGHT NOW. TRY AGAIN LATER.</div>');
      })();
    }
  });
  const move = (d: number) => { cursor[who] = (cursor[who] + d + n) % n; audio.play('menu'); paint(d); };
  const confirm = () => {
    if (!isUnlocked(ROSTER[cursor[who]].id)) {
      audio.play('back');
      main.querySelector('.card')?.classList.add('shake');
      window.setTimeout(() => main.querySelector('.card')?.classList.remove('shake'), 400);
      return;
    }
    audio.play('confirm');
    if (campaignPick) { campaignPicked(ROSTER[cursor[0]].id); return; }
    if (mode === 'online') { onlinePicked(ROSTER[cursor[0]].id); return; }
    if (who === 0 && mode === '2p') { picks[0] = ROSTER[cursor[0]].id; who = 1; paint(); return; }
    if (who === 0) {
      picks[0] = ROSTER[cursor[0]].id;
      const others = rivalPool().filter((id) => id !== picks[0]);
      picks[1] = challenge && challenge !== picks[0] ? challenge : others[Math.floor(Math.random() * others.length)];
      if (challenge) difficulty = 'hard';
    } else picks[1] = ROSTER[cursor[1]].id;
    arenaSelect();
  };
  s.querySelector('.cs-arrow.l')!.addEventListener('click', () => move(-1));
  s.querySelector('.cs-arrow.r')!.addEventListener('click', () => move(1));
  peekL.addEventListener('click', () => move(-1));
  peekR.addEventListener('click', () => move(1));
  goBtn.addEventListener('click', () => { audio.unlock(); confirm(); });
  dots.querySelectorAll('i').forEach((d, k) => d.addEventListener('click', () => { const dir = k - cursor[who]; if (dir) { cursor[who] = k; audio.play('menu'); paint(dir); } }));
  // swipe anywhere on the carousel; a plain tap on the big card selects
  const car = s.querySelector('.cs-car') as HTMLElement;
  let sx = 0, sy = 0, lx = 0, ly = 0, down = false;
  const finish = (target: EventTarget | null, tapOk: boolean) => {
    if (!down) return;
    down = false;
    const dx = lx - sx, dy = ly - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
    else if (tapOk && Math.abs(dx) < 10 && Math.abs(dy) < 10 && main.contains(target as Node)) confirm();
  };
  car.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.cs-arrow, .cs-peek, button')) return; // those have their own clicks
    down = true;
    ({ x: sx, y: sy } = toApp(e.clientX, e.clientY));
    lx = sx; ly = sy;
  });
  car.addEventListener('pointermove', (e) => { if (down) ({ x: lx, y: ly } = toApp(e.clientX, e.clientY)); });
  car.addEventListener('pointerup', (e) => { ({ x: lx, y: ly } = toApp(e.clientX, e.clientY)); finish(e.target, true); });
  // the browser may take over a drag (scroll / image drag): still count the swipe it had made so far
  car.addEventListener('pointercancel', () => finish(null, false));
  paint();
  const goBack = () => {
    if (who === 1) { who = 0; paint(); } else if (challenge) { challenge = null; paint(); } else if (mode === 'online') leaveOnline(); else modeScreen();
  };
  setBack(goBack);
  onMenuInput = (e) => {
    if (e.l) move(-1);
    if (e.r) move(1);
    if (e.ok) confirm();
    if (e.back) goBack();
  };
}

// ---------------------------------------------------------------- campaign
/** Run `fn` only the first time (a double tap must not act twice). */
function once(fn: () => void) { let done = false; return () => { if (!done) { done = true; fn(); } }; }

function settleCampaign(won: boolean) {
  if (!campaign || campaignMove) return;
  campaignMove = recordResult(campaign.id, won);
  if (campaignMove.cleared) campaignBossNew = campaign.id !== BOSS_ID && earnBoss();
}

/** Leaving a campaign match counts as a loss: say so first. */
function confirmQuit(quit: () => void) {
  if (!paused) paused = true;
  const s = show(`<div class="title-h">QUIT THE MATCH?</div><div class="sub">QUITTING COUNTS AS A LOSS</div>`, 'clear');
  const back = () => { paused = false; clearScreens(); };
  menu(s, [
    { label: 'KEEP PLAYING', action: back },
    { label: 'QUIT', action: once(() => { settleCampaign(false); quit(); }) },
  ], back);
}

function campaignSelect() {
  mode = '1p';
  shareScreen = false;
  campaign = null;
  campaignPick = true;
  void charSelect();
}

function campaignPicked(id: string) {
  const run = getRun(id);
  const fresh = () => { startRun(id); scene('intro', id, () => ladderScreen(id)); };
  if (!run) { fresh(); return; }
  const s = show(`<div class="title-h">${charById(id).name}</div><div class="sub">${progressLine(id)}</div>`);
  menu(s, [
    { label: `CONTINUE · LEVEL ${run.level}`, action: () => ladderScreen(id) },
    { label: 'NEW RUN', action: () => {
      const c = show(`<div class="title-h">START OVER?</div><div class="sub">THIS RUN'S PROGRESS WILL BE LOST</div>`);
      menu(c, [{ label: 'KEEP MY RUN', action: () => campaignPicked(id) }, { label: 'START OVER', action: once(fresh) }], () => campaignPicked(id));
    } },
  ], campaignSelect);
}

let shipped = new Set<string>(); // assets in this build, loaded at start so a scene can begin inside the tap
void assetList().then((l) => { shipped = new Set(l); });

/** A story scene, the first time this run reaches it. */
function scene(kind: SceneKind, id: string, then: () => void) {
  const run = getRun(id);
  if (kind !== 'ending' && run?.seen.includes(kind)) { then(); return; }
  if (kind !== 'ending') markSeen(id, kind);
  playScene({ show, setInput: (h) => { onMenuInput = h; }, sound: (n) => audio.play(n), has: (p) => shipped.has(p), muted: () => audio.muted }, kind, id, then);
}

async function ladderScreen(id: string, mv?: LadderMove) {
  campaignPick = false;
  const run = getRun(id);
  if (!run) { modeScreen(); return; }
  const ids = [...run.order, bossOf(id)];
  const thumbs = Object.fromEntries(await Promise.all(ids.map(async (c) => [c, await cardVisual(c)] as const)));
  const m = nextMatch(id);
  const hidden = m.foe === bossOf(id) && bossHidden(id, run.level);
  const s = show(`<div class="ladder">
    <div class="ld-list">${ladderHtml(id, thumbs)}</div>
    <div class="ld-side">
      <div class="ld-h">${m.level === BOSS_LEVEL ? 'THE BOSS' : `LEVEL ${m.level}`}</div>
      <div class="card p2 ld-card ${hidden ? 'secret' : ''}" style="--cc:${charById(m.foe).colors.primary}">${thumbs[m.foe]}<div class="nm">${m.foeName}</div></div>
      <div class="sub">${m.arenaName}</div>
    </div></div>`, 'ladder-screen');
  // slide the marker from the old level to the new one
  const row = (n: number) => s.querySelector(`[data-n="${n}"]`);
  if (mv && mv.from !== mv.to) {
    row(mv.to)?.classList.add(mv.to > mv.from ? 'came-up' : 'came-down');
    audio.play(mv.to > mv.from ? 'charge' : 'drop');
  }
  const side = s.querySelector('.ld-side') as HTMLElement;
  const pts = freePoints(charProfile(id));
  menu(side, [
    { label: 'FIGHT', action: once(() => campaignFight(id)) },
    ...(pts > 0 ? [{ label: `SPEND ${pts} POINT${pts > 1 ? 'S' : ''}`, action: () => openUpgrades(() => void ladderScreen(id), id) }] : []),
  ], campaignSelect);
}

function campaignFight(id: string) {
  const run = getRun(id);
  if (!run) { modeScreen(); return; }
  const go = () => {
    campaign = { id };
    campaignPick = false;
    mode = '1p';
    challenge = null;
    picks = [id, opponent(run, id)];
    arenaIdx = LEVELS[run.level - 1].arena;
    void vsScreen();
  };
  if (run.level === BOSS_LEVEL) scene('reveal', id, go);
  else if (run.level === BOSS_LEVEL - 1) scene('rival', id, go);
  else go();
}

function campaignEnding(id: string) {
  const unlocked = campaignBossNew;
  // an ending video brings its own sound; the still plays over the title music
  if (shipped.has(`assets/story/${id}/ending.mp4`)) audio.stopMusic();
  else audio.startTitleMusic();
  scene('ending', id, () => {
    audio.startTitleMusic();
    if (!unlocked) { modeScreen(); return; }
    void cardVisual(BOSS_ID).then((v) => {
      audio.play('super');
      const s = show(`<div class="title-h">JETT RIOT UNLOCKED</div><div class="card p1" style="width:min(24vw,200px)">${v}<div class="nm">${charById(BOSS_ID).name}</div></div><div class="sub">PLAY HIM IN VS CPU, 2 PLAYER AND ONLINE</div>`);
      menu(s, [{ label: 'CONTINUE', action: modeScreen }], modeScreen);
    });
  });
}

// ---------------------------------------------------------------- unlock fighters
async function unlockScreen() {
  const visuals = await Promise.all(LOCKED_FIGHTERS.map((id) => cardVisual(id)));
  const status = (id: string) => {
    const by = unlockedBy(id);
    return by ? `<i class="ok">✓ ${by === 'bought' ? 'OWNED' : 'UNLOCKED'}</i>` : `<i>BEAT ON HARD${storeAvailable() ? ` · ${priceOf(fighterProduct(id))}` : ''}</i>`;
  };
  const s = show(`<div class="title-h">UNLOCK FIGHTERS</div>
    <div class="shop-row">${LOCKED_FIGHTERS.map((id, k) => `<div class="card shop-card ${isUnlocked(id) ? '' : 'locked'}" data-id="${id}" style="--cc:${charById(id).colors.primary}">${visuals[k]}<div class="nm">${charById(id).name.split(' ')[0]}${status(id)}</div></div>`).join('')}</div>
    <div class="shop-note">${allUnlocked() ? 'ALL 8 FIGHTERS UNLOCKED. THANK YOU!' : `TAP A FIGHTER TO CHALLENGE THEM ON HARD${storeAvailable() ? ' OR BUY THEM' : ' · INSTANT UNLOCKS IN THE IPHONE / ANDROID APP'}`}</div>`);
  s.querySelectorAll('.shop-card').forEach((c) => c.addEventListener('click', () => {
    audio.play('confirm');
    mode = '1p';
    void charSelect((c as HTMLElement).dataset.id);
  }));
  const items: { label: string; action: () => void }[] = [];
  if (storeAvailable() && !allUnlocked()) {
    items.push({ label: `FULL ROSTER · ALL 4 · ${priceOf(ROSTER_PRODUCT)}`, action: () => void buy(ROSTER_PRODUCT).then((r) => { if (r === 'bought') audio.play('super'); void unlockScreen(); }) });
  }
  if (storeAvailable()) {
    items.push({ label: 'RESTORE PURCHASES', action: () => void restorePurchases().then((r) => {
      void unlockScreen().then(() => {
        const msg = r === 'error' ? "COULDN'T REACH THE STORE. TRY AGAIN LATER." : r === 0 ? 'NOTHING TO RESTORE ON THIS ACCOUNT.' : typeof r === 'number' ? `RESTORED ${r} FIGHTER${r > 1 ? 'S' : ''}.` : '';
        if (msg) screens.querySelector('.shop-note')!.textContent = msg;
      });
    }) });
  }
  items.push({ label: 'BACK', action: modeScreen });
  menu(s, items, modeScreen);
}

// ---------------------------------------------------------------- online versus
function onlineScreen() {
  const s = show(`<div class="title-h">ONLINE VERSUS</div>`);
  menu(s, [
    { label: 'CREATE ROOM', action: () => void connectRoom(newRoomCode(), true) },
    { label: 'JOIN ROOM', action: () => joinScreen() },
  ], modeScreen);
  s.insertAdjacentHTML('beforeend', `<div class="hint">CREATE A ROOM AND SEND THE 4-LETTER CODE TO A FRIEND</div>`);
}

function joinScreen() {
  const s = show(`<div class="title-h">JOIN ROOM</div>
    <input class="room-input" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE">
    <div class="net-err"></div>`);
  const input = s.querySelector('.room-input') as HTMLInputElement;
  const go = () => {
    const code = cleanCode(input.value);
    if (code.length === 4) void connectRoom(code, false);
    else (s.querySelector('.net-err') as HTMLElement).textContent = 'ENTER THE 4-LETTER CODE';
  };
  input.addEventListener('input', () => { input.value = cleanCode(input.value); });
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
  menu(s, [{ label: 'JOIN', action: go }], onlineScreen);
  onMenuInput = (e) => { if (e.back) onlineScreen(); }; // typing must not drive the menu
  window.setTimeout(() => input.focus(), 50);
}

async function connectRoom(code: string, creating: boolean) {
  leaveOnline(false);
  const s = show(`<div class="title-h">ROOM <span class="room-code">${code}</span></div><div class="sub blink">CONNECTING…</div>`);
  setBack(() => leaveOnline());
  onMenuInput = (e) => { if (e.back) leaveOnline(); };
  try {
    link = await RoomLink.join(code);
  } catch (err) {
    if (!s.isConnected) return;
    const e = show(`<div class="title-h">ONLINE VERSUS</div><div class="net-err">${(err as Error).message}</div>`);
    menu(e, [{ label: 'BACK', action: onlineScreen }], onlineScreen);
    return;
  }
  if (!s.isConnected) { link.close(); link = null; return; } // backed out while connecting
  mode = 'online';
  remotePick = null;
  peerHasJett = false;
  waitingToGo = false;
  votes = { me: false, them: false };
  link.onMessage = onNetMessage;
  link.onLeft = opponentLeft;
  const onMatched = () => { link?.send({ t: 'hi', jett: true }); void charSelect(); };
  link.onPeer = onMatched;
  if (link.peer) { onMatched(); return; }
  s.querySelector('.sub')!.outerHTML = creating
    ? `<div class="sub">SEND THIS CODE TO A FRIEND</div><div class="sub blink">WAITING FOR A PLAYER TO JOIN…</div>`
    : `<div class="sub blink">WAITING FOR THE OTHER PLAYER…</div>`;
}

/** A fighter id from the network, or null unless it's one of ours. */
const fighterId = (v: unknown): string | null => (typeof v === 'string' && playable().some((c) => c.id === v) ? v : null);

function onNetMessage(m: Msg) {
  if (m.t === 'in' || m.t === 'sync') {
    if (m.g !== matchGen) return;
    if (session) session.receive(m as NetMsg);
    else netBuffer.push(m as NetMsg);
  } else if (m.t === 'hi') {
    peerHasJett = m.jett === true;
  } else if (m.t === 'pick') {
    // Everything from the other player is untrusted: fighter ids reach HTML (portrait URLs), so only
    // ids from the roster are accepted.
    const c = fighterId(m.c);
    if (!c) return;
    remotePick = c;
    if (waitingToGo) arenaChosen();
  } else if (m.t === 'go' && link?.idx === 1) {
    const p1 = fighterId(m.p1), p2 = fighterId(m.p2), arena = Number(m.arena);
    if (!p1 || !p2 || !Number.isInteger(arena) || arena < 0 || arena >= ARENAS.length) return;
    picks = [p1, p2];
    arenaIdx = arena;
    startOnline();
  } else if (m.t === 'again') {
    votes.them = true;
    maybeRematch();
  }
}

/** This player locked in a fighter: the host chooses the arena next, the guest waits for the host. */
function onlinePicked(id: string) {
  if (!link) return;
  link.send({ t: 'hi', jett: true });
  if (id === BOSS_ID && !peerHasJett) {
    const s = show(`<div class="title-h">${charById(id).name}</div><div class="sub">YOUR OPPONENT'S VERSION DOESN'T HAVE JETT YET</div>`);
    menu(s, [{ label: 'PICK SOMEONE ELSE', action: () => void charSelect() }], () => void charSelect());
    return;
  }
  picks[link.idx] = id;
  link.send({ t: 'pick', c: id });
  if (link.idx === 0) arenaSelect();
  else {
    const s = show(`<div class="title-h">${charById(id).name}</div><div class="sub blink">THE HOST IS CHOOSING THE ARENA…</div>`);
    setBack(() => void charSelect());
    onMenuInput = (e) => { if (e.back) void charSelect(); };
    void s;
  }
}

/** Arena picked. Offline: on to the VS screen. Online host: start once the opponent has picked. */
function arenaChosen() {
  if (mode !== 'online' || !link) { void vsScreen(); return; }
  if (!remotePick) {
    waitingToGo = true;
    show(`<div class="title-h">${ARENAS[arenaIdx].name}</div><div class="sub blink">WAITING FOR YOUR OPPONENT TO PICK…</div>`);
    setBack(() => { waitingToGo = false; arenaSelect(); });
    return;
  }
  waitingToGo = false;
  picks[1] = remotePick;
  link.send({ t: 'go', p1: picks[0], p2: picks[1], arena: arenaIdx });
  startOnline();
}

function startOnline() {
  matchGen++;
  votes = { me: false, them: false };
  session = null;
  netBuffer = [];
  void vsScreen();
}

function maybeRematch() {
  if (!votes.me || !votes.them || !link) return;
  if (link.idx === 0) {
    link.send({ t: 'go', p1: picks[0], p2: picks[1], arena: arenaIdx });
    startOnline();
  } // the guest starts when the host's 'go' arrives
}

function opponentLeft() {
  const wasPlaying = !!session && game?.phase !== 'matchEnd';
  link?.close();
  link = null;
  session = null;
  mode = '1p';
  hudEl.classList.add('hidden');
  void startDemo();
  const s = show(`<div class="title-h">OPPONENT LEFT</div><div class="sub">${wasPlaying ? 'THE MATCH WAS ABANDONED' : 'THE ROOM IS CLOSED'}</div>`);
  menu(s, [{ label: 'OK', action: () => { audio.startTitleMusic(); modeScreen(); } }], modeScreen);
}

function leaveOnline(toMenu = true) {
  link?.close();
  link = null;
  session = null;
  netBuffer = [];
  if (mode === 'online') mode = '1p';
  if (!toMenu) return;
  if (!demo) { hudEl.classList.add('hidden'); audio.startTitleMusic(); void startDemo(); }
  onlineScreen();
}

function arenaSelect() {
  const s = show(`<div class="title-h">SELECT ARENA</div><div class="arena-grid"></div><div class="hint">←→ CHOOSE · ENTER / Ⓐ FIGHT!</div>`);
  const grid = s.querySelector('.arena-grid')!;
  const cards = ARENAS.map((a, i) => {
    const d = document.createElement('div');
    d.className = 'arena-card';
    // the arena's painted backdrop as the preview; the sky/sand gradient shows if it's missing or still loading
    d.style.backgroundImage = `url(assets/arenas/${a.id}/backdrop.jpg), linear-gradient(180deg, ${a.sky[0]}, ${a.sky[1]} 55%, ${a.sky[2]} 60%, ${a.sand[0]} 62%, ${a.sand[1]})`;
    d.innerHTML = `${a.feature ? `<div class="feat">${a.feature}</div>` : ''}<div class="nm">${a.name}<br><span class="nation">${a.subtitle}</span></div>`;
    d.addEventListener('pointerenter', () => { arenaIdx = i; paint(); });
    d.addEventListener('click', () => { arenaIdx = i; audio.play('confirm'); arenaChosen(); });
    grid.appendChild(d);
    return d;
  });
  const paint = () => cards.forEach((c, i) => c.classList.toggle('sel', i === arenaIdx));
  paint();
  onMenuInput = (e) => {
    if (e.l || e.r) { arenaIdx = (arenaIdx + (e.l ? ARENAS.length - 1 : 1)) % ARENAS.length; audio.play('menu'); paint(); }
    if (e.ok) { audio.play('confirm'); arenaChosen(); }
    if (e.back) charSelect();
  };
  setBack(charSelect);
}

async function vsScreen() {
  const [v1, v2] = await Promise.all([cardVisual(picks[0]), cardVisual(picks[1])]);
  const c1 = charById(picks[0]), c2 = charById(picks[1]);
  show(`
    <div style="display:flex;align-items:center;gap:4vw">
      <div class="card p1" style="width:24vw">${v1}<div class="nm">${c1.name}</div></div>
      <div class="logo"><div class="l2" style="font-size:9vw">VS</div></div>
      <div class="card p2" style="width:24vw;transform:scaleX(-1)">${v2}<div class="nm" style="transform:scaleX(-1)">${c2.name}</div></div>
    </div>
    <div class="sub">${ARENAS[arenaIdx].name} · ${ARENAS[arenaIdx].subtitle}</div>`);
  audio.play('super');
  const m = mode, gen = matchGen;
  // the opponent may leave (or the player back out) during the VS screen
  window.setTimeout(() => { if (mode === m && gen === matchGen && (m !== 'online' || link)) beginVersus(); }, 2200);
}

function togglePause() {
  if (session) {
    // online: the match can't stop for one player; this is just a quit menu over the running game
    if (screens.childElementCount) { clearScreens(); return; }
    const s = show(`<div class="title-h">ONLINE MATCH</div>`, 'clear');
    menu(s, [
      { label: 'KEEP PLAYING', action: () => clearScreens() },
      { label: 'QUIT MATCH', action: () => leaveOnline() },
      ...storeItem(),
    ], () => clearScreens());
    return;
  }
  paused = !paused;
  if (paused) {
    const s = show(`<div class="title-h">PAUSED</div>`, 'clear');
    menu(s, [
      { label: 'RESUME', action: () => { paused = false; clearScreens(); } },
      ...fullItem(() => { paused = false; clearScreens(); }),
      { label: 'QUIT TO TITLE', action: () => { if (campaignLive()) { confirmQuit(() => { paused = false; void startDemo(); titleScreen(); }); return; } paused = false; void startDemo(); titleScreen(); } },
      ...storeItem(),
    ], () => { paused = false; clearScreens(); });
  } else clearScreens();
}

function showResults() {
  hudEl.classList.add('hidden');
  const wi = game.matchWinner;
  const w = charById(game.players[wi].charId);
  const me = mode === 'online' && link ? link.idx : mode === '1p' ? 0 : -1;
  const headline = me < 0 ? `PLAYER ${wi + 1} WINS` : wi === me ? 'YOU WIN!' : 'YOU LOSE';
  // VS CPU on HARD: beating a locked fighter unlocks them
  const foe = picks[1];
  const earned = !campaign && mode === '1p' && wi === 0 && difficulty === 'hard' && isLockedFighter(foe) && earnUnlock(foe);
  const unlockHtml = earned
    ? `<div class="vic-unlock"><span>NEW FIGHTER UNLOCKED</span><b>${charById(foe).name}</b></div>`
    : mode === '1p' && wi !== 0 && challenge && !isUnlocked(challenge)
      ? `<div class="vic-unlock miss"><span>SO CLOSE</span><b>BEAT ${charById(challenge).name.split(' ')[0]} ON HARD TO UNLOCK</b></div>`
      : '';
  if (earned) { audio.play('super'); challenge = null; }
  const lines = campaign && campaignMove ? resultLines(campaignMove, wi === 0, campaign.id) : null;
  const st = hype.stats;
  const shortName = (p: number) => charById(game.players[p].charId).name.split(' ')[0];
  const stats = [
    st.fastest.p >= 0 ? `<div><span>FASTEST SHOT</span><b>${st.fastest.kmh}<small> KM/H</small></b><i>${shortName(st.fastest.p)}</i></div>` : '',
    `<div><span>LONGEST RALLY</span><b>${st.longestRally}<small> HITS</small></b></div>`,
    `<div><span>SUPERS SCORED</span><b>${st.supersScored[0]} - ${st.supersScored[1]}</b></div>`,
  ].join('');
  const ach = newAchievements.length
    ? `<div class="ach-unlocked"><div class="ach-h">ACHIEVEMENTS UNLOCKED</div>${newAchievements
        .map((a) => `<div class="ach-row"><b>${a.name}</b><span>${a.desc}</span><i>+${a.points} PT${a.points > 1 ? 'S' : ''}</i></div>`)
        .join('')}</div>`
    : '';
  const s = show(`
    <div class="vic ${wi === 0 ? 'vic-l' : 'vic-r'}" style="--c1:${w.colors.primary};--c2:${w.colors.secondary}">
      <div class="vic-band"><div class="cutin-lines"></div></div>
      <img class="vic-art" alt="">
      <div class="vic-info">
        <div class="vic-head ${me >= 0 && wi !== me ? 'lose' : ''}">${headline}</div>
        <div class="winner">${w.name}</div>
        <div class="vic-quote">“${winQuote(w.id)}”</div>
        <div class="vic-sets">SETS ${game.sets[0]} - ${game.sets[1]}</div>
        ${lines ? `<div class="vic-unlock ${wi === 0 ? '' : 'miss'}"><span>${lines.sub}</span><b>${lines.head}</b></div>` : unlockHtml}
        <div class="vic-stats">${stats}</div>
        ${ach}
      </div>
    </div>`, 'results clear');
  const info = s.querySelector('.vic-info') as HTMLElement;
  void uiImageURL(w.id, 'cutin', 'win').then((u) => { (s.querySelector('.vic-art') as HTMLImageElement).src = u; });
  const pts = tracker ? freePoints(charProfile(picks[0])) : 0;
  if (mode === 'online' && link) {
    votes = { me: false, them: votes.them };
    menu(info, [
      { label: 'REMATCH', action: () => { votes.me = true; link?.send({ t: 'again' }); s.querySelector('.menu .btn')!.textContent = votes.them ? 'STARTING…' : 'WAITING FOR OPPONENT…'; maybeRematch(); } },
      { label: 'LEAVE', action: () => leaveOnline() },
    ]);
    return;
  }
  if (campaign && campaignMove) {
    const id = campaign.id, mv = campaignMove;
    const go = once(() => { if (!mv.cleared) audio.startTitleMusic(); void startDemo(); if (mv.cleared) campaignEnding(id); else ladderScreen(id, mv); });
    menu(info, [
      { label: 'CONTINUE', action: go },
      ...(pts > 0 && !mv.cleared ? [{ label: `SPEND ${pts} UPGRADE POINT${pts > 1 ? 'S' : ''}`, action: once(() => { audio.startTitleMusic(); void startDemo(); openUpgrades(() => ladderScreen(id, mv), id); }) }] : []),
    ]);
    return;
  }
  menu(info, [
    ...(pts > 0 ? [{ label: `SPEND ${pts} UPGRADE POINT${pts > 1 ? 'S' : ''}`, action: () => { audio.startTitleMusic(); void startDemo(); openUpgrades(modeScreen, picks[0]); } }] : []),
    { label: 'REMATCH', action: () => beginVersus() },
    { label: 'CHARACTER SELECT', action: () => { audio.startTitleMusic(); void startDemo(); charSelect(); } },
    { label: 'TITLE', action: () => { void startDemo(); titleScreen(); } },
    ...storeItem(),
  ]);
}

let pauseBtn: HTMLElement | null = null;
if (touch) {
  const pb = document.createElement('button');
  pb.className = 'pause-btn';
  pb.textContent = 'II';
  pb.addEventListener('click', () => { if (!demo && game.phase !== 'matchEnd') togglePause(); });
  document.getElementById('app')!.appendChild(pb);
  pauseBtn = pb;
}

// iOS Safari ignores user-scalable=no in the viewport tag. Block its zoom gestures directly: a second tap within
// 350 ms (double-tap zoom: tapping A fast to power up), pinch, and Safari's own gesture events.
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = performance.now();
  // menu controls keep their fast double taps (CSS touch-action already stops zoom on them)
  const control = (e.target as HTMLElement | null)?.closest?.('input, textarea, button, a, .card, .arena-card, .cs-dots i, .shop-card');
  if (now - lastTouchEnd < 350 && e.cancelable && !control) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

// Browsers only allow audio after a user gesture: unlock on the first key, tap or click anywhere.
// Leaving the app (home button, app switcher, lock): pause the match and go silent; resume on return.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    audio.suspend();
    if (!demo && game && game.phase !== 'matchEnd' && !paused && !session) togglePause();
  } else audio.resume();
});

const firstGesture = () => {
  audio.unlock();
  // start the right music inside the gesture (iOS only allows media to begin from a tap)
  if (game && !demo) audio.startMusic(arenaIdx);
  else audio.startTitleMusic();
};
for (const ev of ['keydown', 'pointerdown', 'touchend'] as const) window.addEventListener(ev, firstGesture, { once: true, capture: true });

// Allow URL shortcuts for testing: ?quick=1 jumps straight into VS CPU.
const params = new URLSearchParams(location.search);
if (import.meta.env.DEV) Object.assign(window, { __game: () => game, __net: () => session });
if (import.meta.env.DEV) Object.assign(window, { __dbg: { renderer, startDemo, beginVersus, showResults, hype, arenas: ARENAS, hud, audio } });
setupOrientation();
setupFullscreen(isTouchDevice());
void initStore(); // apps only: real prices + re-sync owned fighters
await startDemo();
(window as unknown as { __booted?: boolean }).__booted = true; // index.html's start-up watchdog
requestAnimationFrame(frame);
if (params.get('room')) {
  // test shortcut: ?room=ABCD&p1=nova joins that room and auto-picks (the host also picks &arena=)
  const pick = params.get('p1') ?? 'vega';
  arenaIdx = Number(params.get('arena') ?? 0);
  void connectRoom(cleanCode(params.get('room')!), true).then(() => {
    // say hi first and give theirs time to arrive: picking Jett needs to know the other build has him
    const auto = () => { link?.send({ t: 'hi', jett: true }); window.setTimeout(() => { if (link) { onlinePicked(pick); if (link.idx === 0) arenaChosen(); } }, 600); };
    if (link?.peer) auto();
    else if (link) link.onPeer = auto;
  });
} else if (import.meta.env.DEV && params.get('campaign')) {
  // dev: ?campaign=vega&level=8 jumps into that run
  const id = params.get('campaign')!;
  const run = startRun(id);
  run.level = Math.max(1, Math.min(BOSS_LEVEL, Number(params.get('level') ?? 1)));
  void ladderScreen(id);
} else if (params.get('quick')) {
  picks = [params.get('p1') ?? 'vega', params.get('p2') ?? 'roxy'];
  arenaIdx = Number(params.get('arena') ?? 0);
  mode = params.get('share') ? '2p' : '1p'; // &share=1: shared-screen 2P (touch devices)
  if (params.get('diff') === 'hard' || params.get('diff') === 'easy') difficulty = params.get('diff') as 'hard' | 'easy';
  shareScreen = mode === '2p';
  beginVersus();
} else titleScreen();
