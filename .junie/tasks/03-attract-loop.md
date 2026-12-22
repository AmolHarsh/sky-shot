# Task 3: the attract loop (pull people into the booth)

Read `.junie/guidelines.md` first and follow it.

## Goal
At an event, the game spends most of its time waiting for the next player. Arcade cabinets fill that time with an "attract loop" that shows what the game looks like and who is winning, so people walking past stop and queue.
Today the start screen (`drawAttract` in `src/render/screens.ts`) is static apart from a few floating orbs. Turn it into a short loop.

## What to build
1. A pure, tested timing helper (for example `src/core/attract.ts`) that, given the time since the start screen appeared, returns which slide is showing and its progress (0..1). The loop repeats forever:
   - **Title** (about 8 s): the current start screen, unchanged.
   - **How it plays** (about 12 s, three 4 s beats): a scripted "ghost" demo of each round drawn with the existing helpers in `src/render/screens.ts` (`orb`, `crosshair`, `glider`):
     1. Flick: a ghost crosshair snaps between three or four orbs and hits each with the usual burst, with a caption "1 · FLICK · Snap to targets".
     2. Track: the glider weaves and the ghost crosshair follows it, with "2 · TRACK · Stay on the glider".
     3. React: the sky flashes and a reaction time pops up, with "3 · REACT · Beat the lightning".
   - **Today's challenge** (about 8 s): a large card with today's top score, for example "Today's best: ACE · 4,620 · Can you beat it?", or "Be the first in today's sky" when nobody has played. Show the top 3 underneath.
2. The "Click anywhere to play" button and the footer stay visible on every slide, and a click or Space/Enter starts a run instantly from any slide, exactly as now.
3. Slides cross-fade (about 400 ms). Keep it smooth at 60 fps with no new allocations per frame (reuse the effect pools in `src/render/fx.ts` or simple maths; nothing may grow over a long day).
4. The ghost demo is drawn only; it must never change the leaderboard, session state or sound. Keep it silent.
5. Restart the loop from the Title slide every time the start screen reappears (after a run or an idle reset).

## Tests
- The timing helper: slide order, durations, wrap-around after one full loop, and the progress value at slide boundaries.
- If you add any pure helper for the ghost paths, test that it is deterministic for a given time.

## Done means
- `npm run typecheck && npm test` pass.
- Large, high-contrast text readable from a distance, matching the current look (sky theme, `C` colours and `text` helper in `src/render/ui.ts`).
- No new dependencies and no network calls. Do not commit.
