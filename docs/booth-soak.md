# Booth soak report

- **Date:** 2026-12-22
- **Chrome:** Chrome/158.0.8127.110
- **Machine:** macOS 27.2.1; Apple M5 Max
- **Runs played:** 200 (12.55 minutes)
- **Game time scale:** 20× (passed to the soak build in the local file URL)
- **Endings:** 160 saved initials, 20 score-card walkaways, 20 mid-run walkaways

Samples are taken every 25 visits, with a final partial batch when needed; each sample follows a forced garbage collection. Frame measurements are the work time inside the game loop, not headless Chrome's reported frame rate; lower is better against the 16.7 ms budget.

| Runs | JS heap after GC (MiB) | DOM nodes | JS listeners | Frame work p50 / p95 / max (ms) (frames) | Saved scores | Score storage (bytes) |
|---:|---:|---:|---:|---:|---:|---:|
| 25 | 1.35 | 46 | 23 | 0.200 / 0.300 / 8.600 (5,500) | 20 | 9,756 |
| 50 | 1.42 | 46 | 23 | 0.200 / 0.300 / 1.200 (5,792) | 40 | 19,430 |
| 75 | 1.42 | 46 | 23 | 0.200 / 0.300 / 1.400 (5,502) | 60 | 29,154 |
| 100 | 1.44 | 46 | 23 | 0.200 / 0.300 / 1.300 (5,782) | 80 | 38,862 |
| 125 | 1.46 | 46 | 23 | 0.200 / 0.300 / 1.200 (5,516) | 100 | 48,556 |
| 150 | 1.47 | 46 | 23 | 0.200 / 0.300 / 1.100 (5,798) | 120 | 58,334 |
| 175 | 1.47 | 46 | 23 | 0.200 / 0.300 / 1.100 (5,501) | 140 | 68,118 |
| 200 | 1.49 | 46 | 23 | 0.200 / 0.300 / 1.200 (5,775) | 160 | 77,934 |

## Verdict

Memory stayed broadly flat after forced garbage collection: 1.35 MiB at the first sample and 1.49 MiB at the last (change +0.14 MiB; the flat threshold is the larger of 5 MiB or 20%). Frame work p50/p95/max was 0.200 / 0.300 / 8.600 ms; the p95 stayed within the 16.7 ms 60 fps budget, including the peak. Every visit reset cleanly to the attract screen (200/200).
