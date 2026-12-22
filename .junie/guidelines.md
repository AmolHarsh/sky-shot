# Sky Shot: guidelines for Junie

Sky Shot is a 90-second aim, tracking and reaction test for an esports event booth (Cloud9 x JetBrains hackathon, Category 3).
It must run all day on one booth PC with no Wi-Fi.

## Stack
- TypeScript (strict), Vite, HTML canvas 2D. No game engine, no runtime dependencies.
- Tests: Vitest (`npm test`). Type check: `npm run typecheck`. Build: `npm run build` (one self-contained `dist/index.html`).

## Layout
- `src/core/`: pure game logic (rounds, scoring, session state machine). No DOM, no timers: time is always passed in as `now` (ms).
- `src/booth/`: booth features (local leaderboard in localStorage, cross-window channel, staff tools).
- `src/render/`: canvas drawing only. Reads state, never changes game rules.
- `src/main.ts`: wires input, sound, rendering and the loop.
- `test/`: Vitest tests. `test/helpers.ts` has simulated players for full-run tests.

## Rules
- Booth-ready first: every run must reset cleanly, nothing may grow without bound (use fixed pools), and nothing may need the network.
- Keep game logic in `src/core` testable with a fake clock; add or update tests with every logic change.
- Original names, artwork and sounds only. Do not reference or recreate Riot Games content.
- Player data is three initials and scores only. Never collect names, emails or photos.
- Plain, short UI copy in English. Large, high-contrast text: the booth screen is read from a distance.
- Before finishing a task: `npm run typecheck && npm test` must pass.
