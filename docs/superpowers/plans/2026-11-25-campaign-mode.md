# Campaign Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (Brice's rule: no Claude subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An 8-level arcade ladder with per-fighter CPU styles, the boss Jett Riot, stories and endings, on local branch `campaign-mode`.

**Architecture:** Pure logic first (`src/ai/styles.ts`, `src/meta/campaign.ts`, sim boss rules), each tested without a browser. Campaign plays as a `mode === '1p'` match with a module-level `campaign` context in `main.ts`, so input, upgrades, tracker and HUD keep working. Jett is a separate export, not in `CHARACTERS`, so every "all 8" rule stays right by default.

**Tech Stack:** TypeScript, Vite, three.js, vitest, DOM menus, localStorage.

**Spec:** `docs/superpowers/specs/2026-11-25-campaign-mode-design.md`

## Global Constraints

- No new dependencies. The sim stays deterministic; the CPU uses only its seeded `rand()`.
- Do not push `campaign-mode` or any campaign art, copy or code. Bundle to `~/Documents/antigravity/disc-riot-backups/` after each task group.
- Touch A/B buttons: never move, resize or restyle; show or hide only.
- Every screen works at 520 px tall and under, by touch, keyboard and gamepad.
- No stand-in art in `public/assets/`. Story text is code, never in the art. All characters 25+, non-explicit.
- Campaign never unlocks Roxy, Brick, Diesel or Zara, and Jett is never sold.
- No em dashes in player-facing copy. Commit after each task with the attribution line.

## Review Focus

- Corrupt or old save (unknown fighter id, level 99, missing fields): that run resets, nothing crashes. (Task 4)
- Result recorded twice (quit after match end, double tap on CONTINUE): moves the ladder once. (Tasks 4 and 8)
- App closed mid-match: the same level replays with no loss. (Task 4)
- Story image or video missing or failing to play: text or still shows and the run continues. (Task 9)
- Boss flag leaking into VS CPU, 2P or online: unlocked Jett always has the normal stats and no second gear. (Task 3)

---

### Task 1: CPU styles with a neutral style that changes nothing

**Files:** Create `src/ai/styles.ts`, `src/ai/cpu.test.ts`. Modify `src/ai/cpu.ts`.

**Interfaces:**
- Produces: `interface CpuStyle { home: number; follow: number; dash: number; supersonic: number; block: number; hold: number; error: number; toss: number; curve: number; lob: number; angle: number; habit: Habit }`, `type Habit = 'none' | 'noRepeat' | 'quickRelease' | 'desperate' | 'netRush' | 'sideToSide' | 'tossDeep' | 'mixedBeat' | 'counter' | 'boss'`, `NEUTRAL: CpuStyle` (home 5.2, follow 0.35, every multiplier 1, angle 0.6, habit 'none'), `STYLES: Record<string, CpuStyle>`, `styleFor(id): CpuStyle` (NEUTRAL when unknown).
- `new CpuPlayer(idx, diff, seed = 1234, style?: CpuStyle)`: `style` omitted means `styleFor(g.players[idx].charId)` at think time.

- [ ] Before touching `cpu.ts`, record a fingerprint of today's CPU: for (vega, kaito), (zara, brick), (nova, saki) at HARD, seeds 1 to 3, play a full match and FNV-1a hash every tick's player x/z, disc x/z, scores (rounded to 1e-6). Paste the 9 hashes into the test as constants.
- [ ] Test `neutral style plays exactly like the original CPU`: same 9 matches with `NEUTRAL` forced on both sides equal those hashes.
- [ ] Implement fields at the points they replace: home x and follow, dash chance, supersonic chance, block chance, hold range, aim error, and `buildShotPlan` thresholds (toss `V*0.12`, curve band `V*0.23`, lob band `V*0.15`, angled 0.6). Neutral must draw the same random numbers in the same order.
- [ ] Run `npx vitest run`: all pass. Commit.

### Task 2: A style for every fighter

**Files:** Modify `src/ai/styles.ts`, `src/ai/cpu.ts`, `src/ai/cpu.test.ts`, `src/sim/balance.test.ts` (report only), `BALANCE.md`.

Values and habits: spec section 6 table. Habits act only on the CPU's own plan: `noRepeat` rerolls a third identical shot type; `quickRelease` holds 0 to 2 ticks after a dash catch; `desperate` doubles supersonic when behind; `netRush` dashes at discs under 14 m/s when its x is within 3 m of the net; `sideToSide` aims opposite its last aim side; `tossDeep` tosses when the opponent stands deeper than 5.8 m; `mixedBeat` picks hold from three fixed beats (6, 16, 30 ticks); `counter` triples the reversal attempt chance when the incoming disc is a super.

- [ ] Test `styles show up in play` (HARD, every pairing, both sides, 4 seeds, measured per fighter): Kaito most dashes per minute; Roxy highest power shots per catch; Brick lowest and Zara highest mean |x| while waiting; Diesel most self-tosses per hold; Saki highest curve-plus-lob share; Nova highest rate of alternating aim sides. Opposing CPU uses its own style.
- [ ] Test `styles keep the CPU deterministic`: same seed twice gives equal hashes.
- [ ] Run the balance matrix (`BALANCE=1 BALANCE_N=12`). Every fighter 40 to 60% overall; tune style dials until true, then fighter stats only if that fails. Record the table in `BALANCE.md`. Commit.

### Task 3: Jett in the sim

**Files:** Modify `src/sim/characters.ts`, `src/sim/game.ts`, `src/sim/types.ts`. Test `src/sim/boss.test.ts`.

**Interfaces:** `JETT: CharacterDef` (id `jett`, spec section 7 unlocked stats and supers, colors crimson `#ff3355` / `#e8eef5`), `BOSS_STATS = { speed: 8.9, power: 25.4, curve: 0.7, reach: 0.9 }`, `charById('jett')` works, `createGame(..., humans, boss = false)`, `GameState.boss: boolean`, `GameState.gear: boolean`, event type `'gear'`.

- [ ] Tests: `boss flag gives player 2 the boss stats`; `unlocked Jett has the roster stats with no boss flag`; `losing a set lights the rockets once` (speed x1.04, `gear` true, one `gear` event, not repeated, not on a tied set or a set he wins); `no gear without the boss flag`; `Jett's three supers fire and resolve`; `CHARACTERS` has 8 entries without `jett`.
- [ ] Implement in `makePlayer` and `endSet`. CPU reads `g.gear`: toss 2x, hold 0.7x. Run all tests. Commit.

### Task 4: Campaign rules and saves

**Files:** Create `src/meta/campaign.ts`, `src/meta/campaign.test.ts`.

**Interfaces:** `RIVALS`, `LEVELS: { diff: Difficulty; band: 'easy'|'normal'|'hard'; opp: number; arena: number }[]` (spec sections 4 and 5), `interface Run { order: string[]; level: number; seen: string[]; losses: number; matches: number }`, `getRun(id): Run | null`, `startRun(id, rand?): Run`, `opponent(run): string`, `recordResult(id, won): { from: number; to: number; cleared: boolean; firstClear: boolean }`, `markSeen(id, scene)`, `clears(id): number`, `best(id): number`. Key `discriot2084.campaign.v1`.

- [ ] Tests: order is the 6 others then the rival, never the player or `jett`; level 8 is `jett`; win moves up; loss at 1 stays, at 2 to 8 drops one; rematch is the same fighter; clearing level 8 ends the run, adds a clear, keeps the best match count; nothing is recorded until `recordResult` (reload replays); corrupt JSON, unknown ids and level 99 reset only that run; `seen` survives a save and load.
- [ ] Implement. Run tests. Commit.

### Task 5: Difficulty tuning by simulated runs

**Files:** Create `src/meta/ladder.test.ts` (opt-in `LADDER=1`). Modify `LEVELS` values.

- [ ] Simulate 200 runs per fighter: player is NORMAL dials, human assists on, at upgrade levels 0 and (2,3,3,2). Print median matches, win rate per level, share of runs over 60 matches.
- [ ] Tune `LEVELS` until the median at half upgrades is 15 to 22 for every fighter and level win rates never rise by more than 5 points going up. Boss win rate for the stand-in 35 to 55%. Record in `BALANCE.md`. Commit.

### Task 6: Jett in the roster

**Files:** Modify `src/meta/store.ts`, `src/meta/progress.ts`, `src/meta/tracker.ts`, `src/ui/upgrades.ts`, `src/main.ts`, `src/ui/victory.ts`. Tests beside each.

**Interfaces:** `BOSS_ID = 'jett'`, `earnBoss(): boolean`, `isUnlocked('jett')`, `playable(): CharacterDef[]` (8 fighters, plus Jett), `rivalPool(): string[]` (Jett only once unlocked).

- [ ] Tests: Jett starts locked; `earnBoss` true once and survives reload; buying the roster does not unlock him; `allUnlocked` ignores him; beating Jett never adds to `rivalsBeaten`; profile has a Jett entry; upgrades skip him while locked.
- [ ] Select screen: ninth card, silhouette, `???`, no stats or supers, BEAT THE CAMPAIGN. Online: each side sends `{ t: 'hi', jett: true }` on entering fighter select and on picking; picking Jett without the other side's `hi` shows "YOUR OPPONENT'S VERSION DOESN'T HAVE JETT YET". Commit.

### Task 7: Hover and rockets

**Files:** Modify `src/render/scene.ts`.

- [ ] For `jett`: sprite lifted 0.25 m with a slow bob, shadow stays on the floor, lean into movement, additive flame sprite at the tail (mirrored for the right side), bigger while dashing and in second gear. `gear` event: burst, shake and the banner ROCKETS LIT. Check in the browser for both sides. Commit.

### Task 8: Campaign screens

**Files:** Create `src/ui/campaign.ts`. Modify `src/main.ts`, `src/ui/styles.css`.

**Interfaces:** `campaignSelect`, `ladderScreen(ctx)`, `campaignResult(ctx)`; `main.ts` holds `campaign: { id: string } | null`.

- [ ] CAMPAIGN first in SELECT MODE; fighter pick with progress; CONTINUE or NEW RUN (confirm); ladder with up and down animation; HUD `LEVEL n`; `startMatch` passes opponent levels, boss flag, band to the tracker and no Hard unlock; results show MOVING UP or DOWN A LEVEL with CONTINUE and no REMATCH; pause QUIT TO TITLE and BACK TO 3D STORE confirm "QUITTING COUNTS AS A LOSS". Every exit clears `campaign`.
- [ ] Browser check at 844x390 and 667x375, touch and keyboard: win, lose at 1, lose at 3, quit, reload mid-match, boss win. Commit.

### Task 9: Story player and copy

**Files:** Create `src/meta/stories.ts`, `src/ui/story.ts`, `src/ui/story.test.ts`.

**Interfaces:** `STORIES: Record<string, { intro: Line[]; rival: string[]; ending: Line[] }>`, `BOSS_REVEAL: Line[]`, `playScene(scene, onDone)`.

- [ ] Tests: all 8 fighters have intro, rival line and ending; no em dashes; a missing image or failed video still calls `onDone`; `onDone` fires once on double tap.
- [ ] Panels with pan, zoom, slam-in, bubbles, tap to advance, SKIP; reduced motion cuts; endings use video when present, else the still; unlock card on first clear. Commit.

### Task 10: Story art from Flow

- [ ] `tools/gen-assets/queue/batch08.md`: 8 intro panels, 2 reveal panels, 8 ending stills (16:9). Generate through Claude in Chrome after confirming 0 credits, approve each at the AAA bar, export JPG at 400 KB or less to `public/assets/story/`. Send Brice the set. Commit.

### Task 11: Private play-test

- [ ] Full test suite, `npm run build`, phone-size pass on every screen, backup bundle, docs (`BALANCE.md`, `CHECKLIST.md`, `PROJECT_MEMORY.md`, vault). Publish to a new private Claude artifact in batches under 64 MB. **Gate: Brice plays on his iPhone.** Public launch only on his OK.

### Task 12: Ending videos (last)

- [ ] 8 clips from the approved ending stills, about 24 credits each, checked one at a time, 6 MB or less, dropped in as `story/<id>/ending.mp4`.
