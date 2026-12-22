# Sky Shot

A 90-second aim, tracking and reaction test for a Cloud9 event booth.
A fan walks up, plays three short rounds, gets a **sky rank** and a skill card with one coaching tip, and puts three initials on today's leaderboard. Then the game resets for the next person.

Built for the **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026**, Category 3: Event Mini Game.

## How a run works

| Round | Time | What you do | What it measures |
|---|---|---|---|
| **Flick** | 25 s | Click orbs as they pop up across the sky. Each one appears far from the last and shrinks as the round goes on. | Speed and accuracy of flick aiming |
| **Track** | 20 s | Keep your crosshair on a glider that weaves and speeds up. | Share of time on target |
| **React** | 5 flashes | Wait for the lightning, then click. Clicking early costs points. | Reaction time, timed from the frame the flash appears |

Your total gives a sky rank: **Cumulus → Stratus → Cirrus → Jet Stream → Sky's the Limit**.
The score card shows your best skill, a tip for your weakest one, and how many of today's players you beat.

## Built to run a booth all day

- **Works offline.** `npm run build` makes one self-contained `dist/index.html` (about 60 KB) with no network calls, so it runs from a USB stick with no Wi-Fi.
- **Clean reset between players.** If nobody touches the mouse for 9 seconds mid-run, or 30 seconds on the score card, the game returns to the start screen on its own.
- **Steady under long use.** Effects use fixed-size pools, so nothing grows during the day. A test plays 1,000 simulated players back to back and checks that every run resets cleanly.
- **Safe leaderboard.** Players enter three initials only; no names, emails or photos. A blocklist stops rude initials. The board is kept on the booth PC and starts fresh each day.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev          # play at http://localhost:5173
npm test             # run the tests
npm run booth        # build the offline version and serve it at http://127.0.0.1:4173
npm run soak         # play 200 visits in headless Chrome and write docs/booth-soak.md
```

## Booth soak

Run `npm run soak` to exercise the built game in headless Chrome. Pass `-- --runs 300` to choose another run count, or set `CHROME_PATH` if Chrome is installed somewhere non-standard. The run is offline and writes its memory, listener, storage and frame-work measurements to [the booth soak report](docs/booth-soak.md).

For an event, open `dist/index.html` in Chrome in full screen (or start Chrome with `--kiosk`).

## Controls

- **Mouse:** play every round; click ▲ ▼ to choose initials, then **Save**.
- **Keyboard (score card):** type letters, ← → to move, Enter to save.
- **Start:** click anywhere, or press Space or Enter.

## Project layout

```
src/core/     game rules: rounds, scoring, sky ranks, session state machine (no DOM; time passed in, so it is testable)
src/booth/    booth features: local leaderboard, cross-window channel
src/render/   canvas drawing: sky, effects, screens
src/audio.ts  sounds, synthesised with Web Audio (no audio files)
test/         Vitest tests, including simulated players
```

All artwork and sound are drawn or synthesised in code. Sky Shot uses no Riot Games names, artwork or sounds.

## Built with JetBrains tools

- **Junie**: JetBrains' AI coding agent. It wrote the booth features: the big-screen leaderboard, the staff panel, the attract loop and the booth soak test. Its project rules are in `.junie/guidelines.md`, the exact briefs it was given are in `.junie/tasks/`, and its run logs are in `docs/junie-logs/`.
- **WebStorm**: this folder opens as a WebStorm project with shared run configurations in `.idea/runConfigurations` (Dev server, Tests, Booth build).

## License

MIT. See [LICENSE](LICENSE).
