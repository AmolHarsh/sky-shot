import { coachTip, skillGrades } from '../src/core/coach';
import type { RunResult } from '../src/core/session';

const run = (flick: number, trackShare: number, react: number): RunResult => ({
  total: flick + Math.round(trackShare * 2000) + react, tier: 'Cirrus', finishedAt: 0,
  flick: { hits: 30, misses: 2, expired: 1, avgHitMs: 600, accuracy: 0.94, points: flick },
  track: { onTargetShare: trackShare, longestLockMs: 3000, points: Math.round(trackShare * 2000) },
  react: { times: [250], bestMs: 250, medianMs: 250, early: 0, missed: 0, points: react },
});

describe('coach', () => {
  it('grades each skill from 0 to 1', () => {
    const g = skillGrades(run(4000, 0.5, 1000));
    expect(g.flick).toBe(1);
    expect(g.track).toBe(0.5);
    expect(g.react).toBe(0.5);
  });
  it('names the weakest and strongest skill and gives a tip for the weakest', () => {
    const c = coachTip(run(1800, 0.3, 1500));
    expect(c.weakest).toBe('track');
    expect(c.strongest).toBe('flick');
    expect(c.tip).toMatch(/^Track tip/);
  });
});
