# Campaign mode: design

Status: DRAFT, waiting for Brice's approval. No product code before that.
Tags: **[Brice]** his decision. **[Seen]** Jarvis proposed it in chat and Brice did not object. **[Call]** Jarvis's call, first shown here.

## 1. Intent

A quick arcade run like classic fighting games: pick a fighter, climb a ladder of opponents that get harder and feel different, beat a special boss, and get a cutscene payoff personal to that fighter. [Brice] Today VS CPU is one match against a random opponent, with no reason to play a second.

**Goals**
- A run with stakes: lose and you drop a level. [Brice]
- Opponents that play differently, not one brain in 8 costumes. [Brice]
- A background story and an ending for each of the 8 fighters. [Brice]
- A boss you beat to unlock as a playable fighter. [Brice asked for a boss tied to an unlock; "beat him and he is playable" is Seen]
- First clear takes about 30 to 45 minutes. [Seen]

**Non-goals:** difficulty picker, online campaign, 2P campaign, branching stories, new arenas, new voice acting, selling anything new.

**Anti-goals (these would make it a failure):** greybox or stand-in boss art; opponents that only differ by speed; a ladder that takes hours; anything that undercuts the fighter store; any change to the Locked touch A/B buttons; looking like a copy of an existing game or film (for the boss: no time travel, puffy vest or pink board).

## 2. Constraints

- Vite, TypeScript, three.js, DOM menus, `localStorage` saves, Capacitor apps. Build on what exists; no new dependencies.
- The sim (`src/sim/`) stays deterministic; online play depends on it. The CPU keeps its seeded random numbers.
- iPhone landscape first: every screen works at 520 px tall and under, by touch, keyboard and gamepad.
- Art comes only from Google Flow (pop-comic style, all characters 25+, non-explicit). Jarvis writes prompts and is first approver; nothing unapproved enters `public/assets/`.
- The GitHub repo is public and every push to `main` goes live. Campaign work stays on local branch `campaign-mode`, unpushed, until Brice OKs making it public. Back it up with a `git bundle` outside the repo after each completed stage. [Call]

## 3. Approaches considered

| Build order | Trade-off |
|---|---|
| Everything, then release | One clean launch; style or difficulty mistakes surface after all the art is done |
| One full run first, then the rest | Proves one complete run early; Jarvis recommended this |
| **Gameplay first, videos last [Brice picked]** | Fastest to playable; endings have no video for a while |

Cutscenes: talking portraits (limp), motion comic for everything (Brice's first pick), **Veo video endings [Brice's final pick]**. Motion comic stays for intros and the boss reveal. [Seen]

CPU: eight separate brains (eight times the bugs), stat changes only (does not change feel), **one shared brain plus per-fighter styles [Seen]**.

## 4. The run

```
 PICK FIGHTER > intro panel
 1-2  warm-ups     easy
 3-5  contenders   normal
 6    tough one    hard
 7    YOUR RIVAL   hard, short pre-fight scene
 8    THE BOSS     reveal panels before, ending after, boss unlocked
```

- **Opponents:** levels 1 to 6 are the six non-rival fighters in random order, shuffled once at run start and saved, so a rematch is the same fighter. Level 7 is the rival. [Seen: fixed order, rival at 7]
- **Rivals [Call]:** Vega and Roxy; Kaito and Nova; Brick and Diesel; Saki and Zara.
- **Arenas [Call]:** 1 Sunset, 2 Pier, 3 Lagoon, 4 Orbital, 5 Sunset, 6 Pier, 7 Lagoon, 8 Orbital.
- **Losing [Brice]:** drop one level; at level 1 you stay. So losing to the boss sends you back to your rival.
- **Story scenes** play the first time you reach them in a run, not on rematches. [Seen]
- **Quitting [Seen]:** quitting from the pause menu (QUIT TO TITLE or BACK TO 3D STORE) counts as a loss, with a confirm that says so. An app close, crash or page reload mid-match replays the match with no penalty. Implementation: the result is only recorded at match end or on a confirmed quit.
- **Who can play:** any fighter the player has unlocked. Locked fighters still appear as opponents. Jett is not selectable in campaign. [Call]
- **Your upgrades apply**, as in VS CPU. [Seen]
- **Upgrade points and achievements count [Call]:** levels 1-2 count as easy, 3-5 normal, 6-8 hard. Fighter unlocks do not: campaign wins never unlock Roxy, Brick, Diesel or Zara. [Seen]
- **Saves [Call]:** key `discriot2084.campaign.v1`; one run per fighter: `{ order, level (1-8), seen: scene ids, losses, matches, clears, bestMatches }`. Corrupt or blocked storage falls back to a fresh run, as the other saves do. After a clear the run resets and `clears` goes up.

## 5. Difficulty

Each level sets the CPU dials and opponent upgrade levels (all four stats). Starting values [Call], tuned by tests:

| Level | reaction (ticks) | error (m) | supersonic | dash | variety | hold min-max | opponent upgrades |
|---|---|---|---|---|---|---|---|
| 1 | 20 | 0.95 | 0 | 0.12 | 0.15 | 18-44 | 0 |
| 2 | 17 | 0.80 | 0.04 | 0.30 | 0.25 | 14-38 | 0 |
| 3 | 13 | 0.60 | 0.10 | 0.55 | 0.40 | 9-30 | 0 |
| 4 | 10 | 0.45 | 0.15 | 0.70 | 0.50 | 6-26 | 1 |
| 5 | 9 | 0.38 | 0.22 | 0.80 | 0.55 | 5-22 | 2 |
| 6 | 7 | 0.28 | 0.34 | 0.95 | 0.65 | 3-16 | 2 |
| 7 | 6 | 0.24 | 0.40 | 1 | 0.70 | 2-14 | 3 |
| 8 | 6 | 0.22 | 0.45 | 1 | 0.75 | 2-12 | 0 (own stats) |

Level 1 equals today's EASY, 4 equals NORMAL, 7 equals HARD plus upgrades. Opponent upgrades use the second `levels` slot `createGame` already has.

**Run-length check:** a simulation plays whole ladders with a CPU stand-in on NORMAL dials with the human assists on, 200 runs per fighter, at zero upgrades and at half upgrades (2, 3, 3, 2). Target median 15 to 22 matches at half upgrades (about 2 minutes each). It is a stand-in, so Brice's iPhone play-test has the final word.

## 6. CPU styles

One shared brain. `CpuPlayer` reads a style by the fighter it plays (`g.players[idx].charId`). Difficulty sets skill; style sets habits. Styles apply in VS CPU and the title demo too. [Seen] A neutral style reproduces today's behavior exactly, and a test locks that.

Style fields: home depth (today 5.2 m from center), how much it follows the disc sideways (0.35), dash, power-shot and toss/block eagerness, shot weights (straight, angle, curve, lob, self-toss), hold time, and one special habit.

| Fighter | Plays like | Dials | Special habit |
|---|---|---|---|
| Vega | balanced | neutral | never repeats the same shot type three times |
| Kaito | dashes at everything, fast throws | dash 1.6x, hold 0.6x | after a dash catch, throws at once |
| Roxy | gambles on power shots | power 1.7x, error 1.1x | power shots more often when behind |
| Brick | parks at the net, bullies | home 2.4 m, angle up, lob down | dashes into slow discs near the net |
| Nova | runs you side to side | follow 0.6, angle up | aims at the side opposite her last throw |
| Diesel | slow and heavy, builds supers | hold 1.3x, toss 2.5x, dash 0.7x | tosses whenever the opponent is deep |
| Saki | curves, lobs and fakes | curve 2x, lob 2x, straight down | holds a varied beat before throwing |
| Zara | sits deep, rarely misses, counters | home 6.4 m, error 0.85x, toss 0.6x | more often tries reversals on supers |
| Jett | fast, aggressive | dash 1.3x, power 1.4x, hold 0.8x | second gear, section 7 |

**Acceptance:** in simulated HARD matches each style must show up in numbers: Kaito most dashes per minute, Roxy most power shots, Brick closest average position to the net, Zara deepest, Diesel most self-tosses, Saki highest curve-plus-lob share, Nova highest rate of alternating sides. Balance stays inside 40 to 60% win rate per fighter in the hard-vs-hard matrix (8 fighters). If a style and balance conflict, balance is fixed with style dials first, and fighter stats only if that fails, since stats change 2P and online too.

## 7. The boss: Jett Riot

A skateboarder dude, 80s style, on a rocket-powered hoverboard, super quick with a lot of power. [Brice] Name, story and look below are Jarvis's draft, shown in chat. [Seen]

- **Jett Riot**, 38, Venice Beach, "Gravity Is for Losers". Bleached mullet, checkered headband, pale blue acid-wash cutoff denim, taped knuckles, chrome board with two flaming thrusters. Founder of the Disc Riot, unbeaten for ten years. His deal: beat him and take anything he owns. Much of it was never his.
- **Stats, boss:** speed 8.9, power 25.4, curve 0.7, reach 0.9. **Unlocked:** speed 8.2, power 24.0, curve 0.7, reach 0.9. Both are starting points; the unlocked version must land in 40 to 60% against the roster. Weak curve and short reach are how you beat him: angles and wide shots.
- **Supers:** AFTERBURNER (`rush`, 1.42), HALFPIPE (`wave`, 1.06), lob CRATER OLLIE (`quake`, radius 1.1, stun 0.3). All existing super types.
- **Second gear (boss only):** after losing a set he lights the rockets for the rest of the match: speed +4%, self-toss chance 2x, hold times 0.7x, bigger flames, a one-time banner. The speed change happens in the sim at set end, from a boss flag set at match creation; no other mode sets it.
- **Hover:** art is drawn standing on the board. Code lifts the sprite about 0.25 m above its shadow, bobs it, leans it into movement and draws thruster flames. No run cycle; run uses a glide pose from clip B.
- **Unlock:** beating him with any fighter makes him playable in VS CPU, 2P and online. Saved in the existing unlock save as earned; never sold, and never counted in the Full Roster or "all 8 unlocked" text. Before that, his card is a silhouette named ??? with no stats or supers and the line BEAT THE CAMPAIGN, and FIGHTER UPGRADES skips him. VS CPU random opponents and the demo include him only once unlocked. [Call]
- **Achievement:** NO RIVALS keeps counting the original 7 rivals; Jett is left out. [Seen] Once unlocked, Jett earns upgrades and achievements like everyone else, and his own NO RIVALS needs any 7 of the original 8. [Call]
- **Online:** an older build does not know Jett, so a match must not start with him unless both builds do; the player sees why. [Call]

## 8. Stories

Panel text and speech bubbles are drawn in code, never in the art. Jarvis writes all copy in the pop-comic voice; Brice can edit any line. Outlines [Call]:

| Fighter | What Jett took | Ending (one 8 s shot) |
|---|---|---|
| Vega | bought the Miami boardwalk and locked the public court she learned on | she kicks the gate open and the boardwalk neon comes back on |
| Kaito | owns the patent on his cyber arm and can switch it off | he crushes the kill switch in that fist |
| Roxy | took her Rio neighborhood's power for his arena lights | she throws the breaker and the hillside lights up |
| Brick | bulldozed his home beach | he drops Jett's tower sign onto the sand and raises his arms |
| Nova | stole her racing team's thrusters for his board | thrusters on her skates, she blasts across the moon |
| Diesel | stole his first track for the Riot's anthem | he drops the original and the speakers shake the stadium |
| Saki | owns her holograms and songs | her holograms bow out and the real Saki steps forward |
| Zara | erased the one set anyone ever took off him | she sets her trophy on Jett's board, frozen in ice |

Each fighter appears alone in the ending shot. Rival scenes: existing portraits, one line each, text differing by direction.

## 9. Screens

- **Menu:** CAMPAIGN becomes the first item in SELECT MODE.
- **Fighter pick:** the existing carousel, showing saved progress (LEVEL 5 OF 8, CLEARED x2). With a saved run: CONTINUE or NEW RUN (confirms first).
- **Ladder:** shown before each match, with the current level, opponent and arena; animates up on a win and down on a loss.

```
 8  ???            < boss stays hidden until reached
 7  ROXY   RIVAL
 6  ZARA
 5  BRICK
 4  KAITO   NORMAL  << YOU   [FIGHT]
 3  SAKI    done
 2  NOVA    done
 1  DIESEL  done
```

- **Match:** unchanged except the HUD label reads `LEVEL 4`. **Results:** the existing screen with MOVING UP or DOWN A LEVEL; button is CONTINUE (plus spend-points when available); no REMATCH.
- **Intro and reveal panels:** full-screen panels with slow pan and zoom, slam-in, sound, speech bubbles; tap to advance, SKIP always there. If the device asks for reduced motion (`prefers-reduced-motion`), panels cut instead of moving; no in-game setting. [Call]
- **Endings:** CONTINUE tap starts an inline video with sound, then a closing line and BOSS UNLOCKED on a first clear. SKIP always there. Loaded only when earned. If a clip is missing or fails to load, the ending still (real Flow art, needed as the clip's first frame) plays as a motion-comic panel with the same text.

## 10. Art from Flow

| When | What | Count |
|---|---|---|
| Gameplay stage | Jett (`queue/batch07.md`): reference sheet (the portrait is cut from it), start image, clips A to E | 2 images, 5 clips |
| Story stage | intro panels (8), Jett reveal panels (2), ending stills (8) | 18 images, 16:9 |
| Last | ending videos from the approved stills, 720p, 16:9, 8 s | 8 clips |

Prompts go in `tools/gen-assets/queue/` as new batches using the existing recipes. Story files: `public/assets/story/<id>/intro.jpg`, `ending.jpg`, `ending.mp4`; `story/jett/reveal1.jpg`, `reveal2.jpg`. Budget: images 400 KB each, clips 6 MB each.

## 11. Build order and gates

1. CPU styles, with style and balance tests.
2. Campaign logic, saves, ladder and results screens, run-length simulation.
3. Jett: sim, unlock, hover rendering. Code with tests can start first; nobody plays him until his Flow art is in. No stand-in art.
4. Story panels and ending stills. **Gate:** Brice plays full runs on his iPhone on a private test build: a new private Claude artifact, published the way the game already is (`dist/index.html` plus `dist/assets/**` as separate files), in several republishes because one call is capped at 64 MB. No bundling changes.
5. Public launch on his OK: merge to `main`, push.
6. Ending videos, each dropped in after approval.

Gate 4 and stage 5 are Brice's decisions; everything else Jarvis does and reports.

**Tests:** ladder moves (win, loss at 1, loss at 2 to 8, clear), quit counts as a loss, reload does not, scene-once rules, save round trip and corrupt save, order fixed on rematch, no store unlock from campaign wins, Jett unlock and exclusions, neutral style identical to today, style numbers, second gear only for the boss, determinism with Jett. Plus a phone-size browser pass on every new screen. Update `BALANCE.md`, `CHECKLIST.md`, `PROJECT_MEMORY.md` as stages land.

## 12. Left to the builder

File layout (suggested: `src/ai/styles.ts`, `src/meta/campaign.ts`, `src/ui/campaign.ts`, `src/ui/story.ts`, so `main.ts` does not grow much), exact tuned numbers, animation timing, layout details, sound choice from existing assets, copy wording.
