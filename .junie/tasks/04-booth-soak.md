# Task 4: booth soak test in a real browser

Read `.junie/guidelines.md` first and follow it.

## Goal
The Category 3 judges ask for proof that a booth game survives repeated use: clean resets between players and steady performance over a long day. `test/session.test.ts` already plays 1,000 simulated players against the pure game logic. Add the same proof for the real thing: the production build, rendering in real Chrome, played over and over.

## What to build
1. A `soak` build mode: `vite build --mode soak --outDir <dir>` produces the normal single-file build, plus the existing test hook (`window.skyshot`, currently dev-only in `src/main.ts`). Production builds (`npm run build`) must stay exactly as they are, with no hook.
2. `scripts/booth-soak.mjs`, run with `npm run soak` (optionally `npm run soak -- --runs 300`):
   - Builds the soak mode into a temporary folder and opens it from `file://` in headless Chrome (`/Applications/Google Chrome.app/...` on macOS, `google-chrome`/`chromium` on Linux; let `CHROME_PATH` override), driven over the Chrome DevTools Protocol with Node's built-in `fetch` and `WebSocket`. No new dependencies.
   - Plays N full visits (default 200) like a person: start, Flick (pointer moves and clicks on the live targets, sometimes missing), Track (follows the glider with some error), React (clicks after the flash, sometimes too early), then the score card. Use real input events (CDP `Input.dispatchMouseEvent`) at screen positions from `window.skyshot.toClient`, so the real input path is exercised.
   - Mixes the endings the booth sees: most players save initials, some walk away from the score card, and some walk away mid-run (so the idle resets are tested).
   - Real time would take about 4 hours for 200 visits, so in soak mode let the game clock run faster (for example a soak-only time scale of 8–10×, read from the URL) with real rendering still on. Aim for 200 visits in under 15 minutes, and state the time scale in the report.
   - Headless frames per second are not meaningful, so measure the **work time of each frame** instead: in soak mode only, time the body of the game loop with `performance.now()` into a fixed-size ring buffer the script can read. Report p50, p95 and max milliseconds per frame against the 16.7 ms budget of 60 fps.
   - Every 25 runs, records: JS heap used after a forced garbage collection (`HeapProfiler.collectGarbage`, then `Performance.getMetrics`), DOM node count, JS event listener count (`Performance.getMetrics` has `JSEventListeners`), the frame work times for that batch, the number of saved scores, and the size of the score storage.
   - Checks after every visit that the game is back on a clean start screen (phase `attract`, no active round, effect pools back to idle) and fails loudly if not.
3. Writes the results to `docs/booth-soak.md`: the date, Chrome version, machine summary (OS and CPU model only), runs played, endings mix, and a table of the samples. Finish with a short plain-English verdict: did memory stay flat, did FPS hold, did every visit reset cleanly.
4. Add a "Booth soak" section to `README.md` linking to the report and showing how to run it.

## Done means
- `npm run typecheck && npm test` pass, and `npm run build` output is unchanged (no hook in production).
- `npm run soak` runs end to end on this Mac and writes `docs/booth-soak.md` with real numbers. Run it once with the default 200 runs and keep that report.
- Do not commit.
