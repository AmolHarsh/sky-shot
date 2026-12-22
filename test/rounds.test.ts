import { FLICK, REACT, TIMING } from '../src/config';
import { makeRng } from '../src/core/math';
import { FlickRound, ReactRound, TrackRound } from '../src/core/rounds';
import { flickHitPoints, reactPoints, tierFor, trackPoints } from '../src/core/scoring';
import { cleanInitials } from '../src/core/initials';

describe('scoring', () => {
  it('rewards faster flicks, within the bounds', () => {
    expect(flickHitPoints(FLICK.fastMs)).toBe(FLICK.hitBase + FLICK.speedBonus);
    expect(flickHitPoints(100)).toBe(FLICK.hitBase + FLICK.speedBonus);
    expect(flickHitPoints(FLICK.slowMs)).toBe(FLICK.hitBase);
    expect(flickHitPoints(5000)).toBe(FLICK.hitBase);
    expect(flickHitPoints(500)).toBeGreaterThan(flickHitPoints(800));
  });
  it('scores reactions from full marks down to zero, and nothing for a missed trial', () => {
    expect(reactPoints(REACT.fastMs)).toBe(REACT.maxPoints);
    expect(reactPoints(REACT.slowMs)).toBe(0);
    expect(reactPoints(null)).toBe(0);
    expect(reactPoints(250)).toBeGreaterThan(reactPoints(350));
  });
  it('clamps tracking share', () => {
    expect(trackPoints(1.5)).toBe(2000);
    expect(trackPoints(-1)).toBe(0);
  });
  it('maps totals to sky ranks and names the next rank', () => {
    expect(tierFor(0).name).toBe('Cumulus');
    expect(tierFor(3200)).toMatchObject({ name: 'Cirrus', next: { name: 'Jet Stream', min: 4000 } });
    expect(tierFor(99999)).toMatchObject({ name: "Sky's the Limit", next: undefined });
  });
});

describe('initials', () => {
  it('uppercases, pads and keeps letters and digits only', () => {
    expect(cleanInitials('c9')).toBe('C9A');
    expect(cleanInitials('a-b!c')).toBe('ABC');
  });
  it('replaces offensive combinations', () => {
    expect(cleanInitials('ass')).toBe('C9F');
  });
});

describe('FlickRound', () => {
  it('scores a hit, penalises a miss, and moves every new target far from the last', () => {
    const r = new FlickRound(0, makeRng(1));
    const first = r.target!;
    r.pointerDown(first.x, first.y, 400);
    expect(r.hits).toBe(1);
    expect(r.points).toBe(flickHitPoints(400));
    const second = r.target!;
    expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThanOrEqual(FLICK.minJump);
    r.pointerDown(second.x + second.r * 3, second.y, 600);
    expect(r.misses).toBe(1);
    expect(r.stats().accuracy).toBe(0.5);
  });
  it('lets an untouched target expire and spawns another', () => {
    const r = new FlickRound(0, makeRng(2));
    r.update(FLICK.lifeMs + 1);
    expect(r.expired).toBe(1);
    expect(r.target).not.toBeNull();
  });
  it('keeps every target inside the play field and ends on time', () => {
    const r = new FlickRound(0, makeRng(3));
    for (let t = 0; t <= TIMING.flickMs + 10; t += 50) {
      r.update(t);
      if (r.target) {
        expect(r.target.x - r.target.r).toBeGreaterThanOrEqual(170);
        expect(r.target.y - r.target.r).toBeGreaterThanOrEqual(210);
        r.pointerDown(r.target.x, r.target.y, t);
      }
    }
    expect(r.done).toBe(true);
    expect(r.target).toBeNull();
  });
});

describe('TrackRound', () => {
  it('counts time on target after the grace period', () => {
    const r = new TrackRound(0, makeRng(4));
    for (let t = 0; t <= TIMING.trackMs; t += 16) { r.pointerMove(r.x, r.y); r.update(t); }
    expect(r.done).toBe(true);
    expect(r.stats().onTargetShare).toBeGreaterThan(0.9);
  });
  it('scores zero when the cursor never reaches the glider', () => {
    const r = new TrackRound(0, makeRng(5));
    r.pointerMove(-500, -500);
    for (let t = 0; t <= TIMING.trackMs; t += 16) r.update(t);
    expect(r.points).toBe(0);
  });
  it('never teleports: the glider moves smoothly even when frames stall', () => {
    const r = new TrackRound(0, makeRng(6));
    let lx = r.x, ly = r.y, worst = 0;
    for (let t = 0; t <= TIMING.trackMs; t += t % 1000 === 0 ? 250 : 16) {
      r.update(t);
      worst = Math.max(worst, Math.hypot(r.x - lx, r.y - ly));
      lx = r.x; ly = r.y;
    }
    expect(worst).toBeLessThan(160);
  });
});

describe('ReactRound', () => {
  const flashTime = (r: ReactRound, from: number) => { let t = from; while (r.phase !== 'flash') { t += 5; r.update(t); } return t; };

  it('measures the reaction from the moment the flash is shown', () => {
    const r = new ReactRound(0, makeRng(7));
    const shown = flashTime(r, 0);
    r.pointerDown(0, 0, shown + 230);
    expect(r.lastMs).toBe(230);
    expect(r.points).toBe(reactPoints(230));
  });
  it('penalises an early click and restarts the wait', () => {
    const r = new ReactRound(0, makeRng(8));
    r.update(100);
    r.pointerDown(0, 0, 200);
    expect(r.early).toBe(1);
    expect(r.phase).toBe('wait');
    expect(r.trial).toBe(0);
  });
  it('skips a trial after too many early clicks so the line keeps moving', () => {
    const r = new ReactRound(0, makeRng(9));
    for (let i = 0; i <= TIMING.reactMaxEarly; i++) r.pointerDown(0, 0, 10 + i);
    expect(r.trial).toBe(1);
    expect(r.times[0]).toBeNull();
  });
  it('counts a trial with no click as missed, and finishes after five trials', () => {
    const r = new ReactRound(0, makeRng(10));
    let t = 0;
    for (let i = 0; i < TIMING.reactTrials; i++) {
      t = flashTime(r, t);
      t += TIMING.reactTimeoutMs + 10;
      r.update(t);
      t += TIMING.reactShowMs + 10;
      r.update(t);
    }
    expect(r.done).toBe(true);
    expect(r.stats()).toMatchObject({ missed: 5, bestMs: null, points: 0 });
  });
});
