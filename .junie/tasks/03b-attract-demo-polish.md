# Task 3b: make the attract demo look like the real game

Read `.junie/guidelines.md` first and follow it. This comes from watching Task 3 on screen.

## What we saw
- The three "How it plays" slides draw a small demo inside a large dark panel (`drawHowItPlays` in `src/render/screens.ts`). On a booth TV the orbs, glider and crosshair look tiny and the slide looks empty, so it does not sell the game. Arcade attract loops show real-looking gameplay, full screen, with a big call to action.
- React demo glitch: `const cycle = beatElapsed % 3_000` inside a 4 s beat makes a second flash at 3.7 s, then "Wait for it…" and a split-second "226 ms" flicker during the cross-fade into the next slide.

## What to change
1. Draw each demo **full screen, the way the real round looks**: no panel box. Reuse what `drawPlay`, `drawReact` and `hud` already draw, at real sizes:
   - **Flick:** real-size orbs (`FLICK.radiusStart`) popping in one at a time at spread-out positions, the ghost crosshair snapping to each, the usual hit look, and gold "+31" style point labels rising. A small score in the HUD that counts up.
   - **Track:** the real target ring and glider at `TRACK.radiusStart`, with the ghost crosshair **on** the glider (gold "locked" ring), and the big "% ON TARGET" readout rising toward about 90%.
   - **React:** one trial per beat: "Wait for it…" for about 0.9 s, the real flash and bolt, then the reaction time with its grade (for example "226 ms · Pro reflexes", using the same `grade` wording as the real round), held until the slide ends.
2. Give each demo slide the same sky colour as its real round (Flick `day`, Track `dusk`, React `night`), keeping `dawn` for the title and challenge slides. `moodFor()` in `src/main.ts` can ask `attractSlideAt(now - session.phaseAt)` while on the start screen. The sky already blends between moods smoothly.
3. Add a clear **DEMO** tag (top left, small pill) on the three demo slides, plus a large caption near the top centre: the round name (for example "FLICK") and its one-line instruction from `ROUND_INFO`.
4. Keep "Click anywhere to play" and the footer on top of everything and fully readable on every slide (check contrast over the bright `day` sky and during the React flash).
5. Keep it silent and allocation-free per frame. Deterministic: the same time gives the same picture. Do not touch session state or the leaderboard.

## Tests
- Any new pure helper (ghost paths, the demo score count, the React beat timeline) is deterministic for a given time and covered by tests, including the React beat having exactly one flash.

## Done means
`npm run typecheck && npm test` pass. Do not commit.
