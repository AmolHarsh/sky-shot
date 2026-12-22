# Task 2: the staff panel and leaderboard tests

Read `.junie/guidelines.md` first and follow it.

## Goal
Booth staff need a few controls during a long event day, without a keyboard-heavy setup and without the players finding them.

## What to build
1. `src/booth/staff.ts`: a small HTML overlay on top of the canvas (plain DOM and CSS is fine here; keep it clean, dark and readable).
   - Opens with Ctrl+Alt+S, or by holding the top-left corner of the screen for 3 seconds (for touch screens). Closes with Esc or a Close button.
   - Controls:
     - Sound on/off.
     - Open the big-screen board (`window.open('?view=board', 'skyshot-board')`).
     - Fullscreen on/off.
     - Download today's scores as CSV, and all scores as CSV (`Leaderboard.toCSV`, saved through a Blob link; no network).
     - Clear today's board, with a second "Yes, clear N scores" confirmation step. Use `Leaderboard.clearDay`, then send a `scores` message so the big screen updates.
   - Booth health, refreshed every second: frames per second (rolling average), time since the page opened, runs started and runs saved since opening, scores stored, and roughly how much localStorage the scores use.
   - While the panel is open the game must not react to clicks under the panel.
2. Wire it into `src/main.ts` for the game view only (not `?view=board`).
3. Extend `test/leaderboard.test.ts` (it already has a round-trip test for `best`) for `src/booth/leaderboard.ts` using `MemoryStorage`: adding and ranking, ties (earlier score wins), the day rolling over at local midnight, `preview` before saving, corrupt JSON being backed up and reset, storage full (oldest half dropped), the 5,000-entry cap, `clearDay`, and CSV escaping.
   - Add the saved best skill as a `best_skill` column in `toCSV`, empty for older scores without it.
4. Put any pure helpers (for example the FPS average or the storage size estimate) in a testable module with tests.

## Done means
- `npm run typecheck && npm test` pass.
- The panel never shows unless staff open it, and closing it leaves the game exactly as it was.
- No new dependencies and no network calls.
