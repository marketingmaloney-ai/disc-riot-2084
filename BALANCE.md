# Balance report (pass 1)

Measured with the headless harness: `BALANCE=1 BALANCE_N=25 npx vitest run src/sim/balance.test.ts --silent=false`.
It plays deterministic CPU-vs-CPU matches (hard vs hard, both court sides, distinct seeds per matchup). 400+ matches take about 5 s.

## Before → after

| Metric | Before | After |
|---|---|---|
| Character overall win % | Roxy **3%** · Vega 47% · Brick 67% · Kaito **75%** | Vega 55% · Roxy 49% · Kaito 45% · Brick 45% |
| Worst matchup | 0% / 100% | 36% / 64% |
| Points from supers | ~all (normal throws never scored) | ~25%; curves ~30% and power shots ~35% carry the rest |
| Super conversion | 56% at 17/match | 34% at 8/match |
| Curve shot conversion | 0% | 31% |
| Power shot conversion | 2% | 16% |
| Point length | 11.5 s, 10 throws | 8.2 s, median 6 throws |
| Hard beats Normal | 46% (no difference) | 97% |
| 5-pt share by arena | 8–30% | 7% (Orbital) → 21% (Lagoon) |

## What changed and why
- **Super charging:** only your *own* toss/block charges a super. Catching the enemy's lob no longer hands the defender a free super, which had been the cause of super spam.
- **Faster game:** discs are ~25% faster, the catch radius is 0.75 → 0.62, and the power-shot multiplier is 1.35 → 1.45.
- **Curve shots** now swing out to the input side and break hard to the **opposite goal corner**. They used to end at the center, where the defender stands.
- **CPU reads like a human:** intercept error grows with shot speed, curve and supers, and curves are read late (the CPU assumes straight flight until the bend is visible). It defends the *center line* of oscillating supers.
- **Supers:**
  - Vega's LASER SURF wave: amp 2.55, freq 8.
  - Kaito's GLITCH STORM zigzag: wider, plus a diagonal drift.
  - Roxy's THUNDER KISS: now a lightning-bolt kink mid-flight (it was a plain straight fireball).
  - Brick's METEOR SLAM: it was unblockable (airborne until the goal line). It now rises, slams down just past the net and **ricochets away from the defender** along the ground.
  - Supers get a 1.12× catch window, since they're big and glowing.
- **Character stats (speed / power / curve):**

  | Character | Speed | Power | Curve |
  |---|---|---|---|
  | Vega | 7.0 | 22.7 | 1.0 |
  | Kaito | 8.2 | 21.3 | 1.35 |
  | Roxy | 7.4 | 23.0 | 0.85 |
  | Brick | 6.4 | 24.3 | 0.75 |

- **5-point zones** are wider on every arena, keeping their order: Orbital 1.1 < Pier 1.35 < Sunset 1.65 < Lagoon 2.05.
- **CPU levels:** easy reaction 15 ticks / error 0.75 m; normal 10 / 0.45; hard 6 / 0.24.

## Known limits
- CPU-vs-CPU can't measure how the game *feels* to a human. The difficulty gaps look extreme in bot-vs-bot play (a small per-point edge compounds over ~40 points), so they still need a human sanity check: Easy should be beatable by a first-timer.
- All tuning constants live in `src/sim/constants.ts` and `src/sim/characters.ts`. Re-run the harness after any change.

# Pass 2: rules aligned with the original Windjammers (1994)

Sources: [Windjammers (Wikipedia)](https://en.wikipedia.org/wiki/Windjammers_(video_game)), [Windjammers France: the basics](https://www.windjammers-france.fr/wiki/wiki-en/the-basics), [Windjammers France: WJ2 moves](https://www.windjammers-france.fr/wiki/wj2-buttons-and-moves), [Windjammers forum: beginner tutorial](https://windjammers.forumgaming.fr/t357-eng-windjammers-tutorial-for-beginners). The Mizuumi wiki and GameFAQs block automated access. No public source gives frame-exact timings, so the numbers below are our own tuning.

| Rule | Original | Now in DISC RIOT |
|---|---|---|
| Set length | 30 s | `SET_TIME = 30` (was 45) |
| Tied set | both players win the set | ✅ both awarded |
| 2–2 in sets | sudden death, first score wins | ✅ `suddenDeath` |
| Power shot | A as or right after the catch | ✅ also accepted up to 5 ticks after the catch (`SUPERSONIC_AFTER`) |
| Power-shot window | wider for the losing player | ✅ +2 ticks when down 4+ in the set |
| Reversal | a timed catch returns a super | ✅ A ≤4 ticks before catching a super fires your super back |
| Miss | 2 pts | ✅ (unchanged) |
| Court barriers | some stages | ⬜ idea for a future arena |

Result (N=50/cell): characters 41–53%, average match 119 s (was ~150 s), supers 32% conversion, power shots 17%, curves 19%.

Not adopted: WJ uses A for the block/toss; we keep it on B so A can't accidentally block when you meant a power shot. Hold-A long dash and negative-edge release would need held-button input in the sim, so they're deferred.

## CPU styles (2026-11-25, branch campaign-mode)
Each fighter now has its own CPU style (`src/ai/styles.ts`); difficulty still sets skill. Before: all eight waited at 5.27 to 5.31 m, dashed 4.6 to 6.5 times a minute and aimed the same way. Now, hard vs hard, per fighter:

| Fighter | Dashes/min | Power shots/catch | Waits at (m) | Self-toss share | Curve + lob share | Switches sides |
|---|---|---|---|---|---|---|
| Kaito | **7.7** | 0.53 | 5.3 | 0.06 | 0.32 | 0.49 |
| Roxy | 6.7 | **0.58** | 5.3 | 0.04 | 0.21 | 0.49 |
| Brick | 6.4 | 0.31 | **3.2** | 0.07 | 0.31 | 0.51 |
| Zara | 6.4 | 0.37 | **6.3** | 0.04 | 0.30 | 0.53 |
| Diesel | 4.6 | 0.24 | 5.2 | **0.20** | 0.30 | 0.52 |
| Saki | 5.8 | 0.33 | 5.3 | 0.06 | **0.47** | 0.50 |
| Nova | 4.3 | 0.39 | 5.3 | 0.05 | 0.24 | **0.62** |

Win rates (1,280 hard-vs-hard matches): vega 48, kaito 55, roxy 51, brick 53, nova 49, diesel 48, saki 44, zara 45. Average match 116 s.
Found on the way: a power-shot tap while moving is a dash, so eager power-shot styles have to plant first; a dash covers about 3.9 m, so dashing at small gaps overshoots.

## Campaign ladder (2026-11-25, branch campaign-mode; retuned the same day after the owner's play-test)
The first version was tuned with a NORMAL CPU as the stand-in player, which won levels 1 to 3 at 95 to 100%. The owner, on a touchscreen, beat 1 to 3 once and then lost levels 4, 3 and 2 in a row. A stand-in a quarter of the way from EASY to NORMAL fits that best (one player, six matches, so a rough fit); against the old ladder with no upgrades it won 99 / 84 / 23 / 8 / 3 / 1 / 2 / 0%. Levels now run from EASY to about 60% of the way to NORMAL, and opponents get no upgrades.

Simulated with that stand-in, 25 runs per fighter (`LADDER=25 npx vitest run src/meta/ladder.test.ts --silent=false`; `PLAYER=1` is a NORMAL-strength player):

| | level 1 to 8 win rate | median matches to clear |
|---|---|---|
| upgrades earned (half by match 23) | 99 97 88 82 80 71 58 50% | 12 to 20 |
| no upgrades at all | 99 97 88 81 71 64 50 38% | 12 to 28 |

A NORMAL-strength player clears it in about 8 straight wins. The fighter styles and the boss's own stats did not change.

## Unlocked Jett (2026-11-25, branch campaign-mode)
The spec's starting reach (0.9) made him win 72% of 640 hard-vs-hard matches. Reach 0.78, with speed 8.2 and power 24.0 kept, gives 51% of 960 (vega 58, kaito 48, roxy 49, brick 52, nova 63, diesel 49, saki 60, zara 32). Re-measure with `JETT=60 npx vitest run src/sim/jett-balance.test.ts --silent=false` (fails outside 40 to 60%). The boss fight has its own stats and did not change.
