# Task 1b: review fixes for the big-screen board

Read `.junie/guidelines.md` first and follow it. These come from reviewing Task 1 on a real two-window setup.

1. **Best skill is "Reaction" for almost everyone.** With 8 realistic scores on the board, all 8 rows said "Reaction", because the board guesses the best skill from saved stats with a formula that favours reaction times. It can also disagree with the player's own score card, which already names their strongest skill (`coachTip(result).strongest` in `src/core/coach.ts`).
   - Store that skill when a score is saved: add `best?: 'flick' | 'track' | 'react'` to `ScoreEntry` / `NewScore` (optional, so scores saved before this change still load) and pass it from the `save` callback in `src/main.ts`.
   - On the board, use `entry.best` when present. Only fall back to the old estimate for entries without it.
   - Use the game's own round names on the board: **Flick**, **Track**, **React** (not "Snap aim", "Tracking", "Reaction").
   - Update `test/board-view.test.ts`, and add a leaderboard round-trip check that `best` is saved and read back.
2. **"Now playing" on the score card.** After the third round the status still reads "Round 3 of 3 · React · 3,960". Show the phase instead:
   - `intro`: "Get ready · Round N of 3 · Flick" (the round about to start)
   - `play`: as now, "Round N of 3 · Track · 1,240"
   - `results`: "Score card · 3,960"
   - `saved`: "Just finished · 3,960"
   Add tests for each phase.
3. **Formatting.** In `src/main.ts` the body of `runGame()` is not indented. Indent it consistently with the rest of the file (2 spaces), without changing behaviour.

Done means `npm run typecheck && npm test` pass. Do not commit.
