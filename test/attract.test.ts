import { ATTRACT_TIMING, attractElapsedAt, attractProgressAt, attractSlideAt, reactDemoPhaseAt } from '../src/core/attract';

describe('attract loop timing', () => {
  it('shows each slide in order for its configured duration', () => {
    expect(attractSlideAt(0)).toBe('title');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs - 1)).toBe('title');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs)).toBe('flick');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs)).toBe('track');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs * 2)).toBe('react');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.howMs - 1)).toBe('react');
    expect(attractSlideAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.howMs)).toBe('challenge');
    expect(ATTRACT_TIMING.titleMs).toBe(8_000);
    expect(ATTRACT_TIMING.howMs).toBe(12_000);
    expect(ATTRACT_TIMING.challengeMs).toBe(8_000);
    expect(ATTRACT_TIMING.beatMs).toBe(4_000);
  });

  it('wraps to Title after a full loop and handles times before the start', () => {
    expect(attractSlideAt(ATTRACT_TIMING.loopMs)).toBe('title');
    expect(attractSlideAt(ATTRACT_TIMING.loopMs + ATTRACT_TIMING.titleMs)).toBe('flick');
    expect(attractSlideAt(-1)).toBe('title');
    expect(attractElapsedAt(ATTRACT_TIMING.loopMs)).toBe(0);
  });

  it('reports progress from 0 to 1 within each slide, including boundaries', () => {
    expect(attractProgressAt(0)).toBe(0);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs / 2)).toBe(0.5);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs)).toBe(0);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs / 2)).toBe(0.5);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs)).toBe(0);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs * 1.5)).toBe(0.5);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs * 2)).toBe(0);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.beatMs * 2.5)).toBe(0.5);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.howMs)).toBe(0);
    expect(attractProgressAt(ATTRACT_TIMING.titleMs + ATTRACT_TIMING.howMs + ATTRACT_TIMING.challengeMs / 2)).toBe(0.5);
    expect(attractProgressAt(ATTRACT_TIMING.loopMs - 1)).toBeGreaterThanOrEqual(0);
    expect(attractProgressAt(ATTRACT_TIMING.loopMs - 1)).toBeLessThan(1);
    expect(attractProgressAt(ATTRACT_TIMING.loopMs)).toBe(0);
  });

  it('shows exactly one React flash, then holds the result through the beat', () => {
    const phases = Array.from({ length: ATTRACT_TIMING.beatMs }, (_, t) => reactDemoPhaseAt(t));
    const flashes = phases.flatMap((phase, t) => phase === 'flash' ? [t] : []);

    expect(reactDemoPhaseAt(0)).toBe('wait');
    expect(reactDemoPhaseAt(899)).toBe('wait');
    expect(reactDemoPhaseAt(900)).toBe('flash');
    expect(reactDemoPhaseAt(1120)).toBe('result');
    expect(reactDemoPhaseAt(ATTRACT_TIMING.beatMs - 1)).toBe('result');
    expect(flashes).toHaveLength(220);
    expect(flashes.every((t, i) => i === 0 || t === flashes[i - 1] + 1)).toBe(true);
  });
});