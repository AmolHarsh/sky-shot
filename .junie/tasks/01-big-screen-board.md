# Task 1: the big-screen live leaderboard (second monitor)

Read `.junie/guidelines.md` first and follow it.

## Goal
At the booth, one PC drives two screens: the game on the player's monitor, and a live leaderboard on a big TV facing the crowd.
Opening `index.html?view=board` in a second window on the same PC must show that leaderboard. It must work with no Wi-Fi and no server: both windows share `localStorage` and talk over `BoothChannel` (`src/booth/channel.ts`).

## What to build
1. `src/booth/board-view.ts`: pure functions, no DOM, that turn data into what the board shows:
   - the top 10 of today (`Leaderboard.today(10)`), each row with rank, initials, score, tier and the player's best skill;
   - which row is "new": the entry saved in the last 8 seconds (pass `now` in);
   - a "Now playing" line from the latest `BoothStatus` (for example "Round 2 of 3 · Track · 1,240"), or idle if the status is older than 5 seconds or the phase is `attract`;
   - side facts: players today, fastest reaction today (initials and ms), all-time best.
2. `src/render/board.ts`: draws that view model on the 1920×1080 canvas, reusing `Sky` (`src/render/sky.ts`) for the background and the helpers and colours in `src/render/ui.ts`.
   - Big, high-contrast text readable from 5 metres. The top 3 rows get gold, silver and bronze accents. The newest row glows for 8 seconds.
   - When nobody has played today, show an inviting empty state ("Be the first in today's sky").
   - Show a short footer: "Play at the booth · 90 seconds · three gamer skills".
3. `src/main.ts`: when the URL has `?view=board`, run the board loop instead of the game (no game input, no sound). Keep the letterboxing.
   - Reload scores on a `scores` message; keep the latest status from `status` messages.
4. Tests in `test/board-view.test.ts` for every function in `board-view.ts`, including ties, an empty day, a stale status and the "new row" window.

## Done means
- `npm run typecheck && npm test` pass.
- Saving a score in the game window updates the board window within a second, with no reload.
- No new dependencies and no network calls.
