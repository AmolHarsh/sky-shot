import { FIELD, FLICK, REACT, TIMING, TRACK, W, H } from '../config';
import { clamp, dist, lerp, median, type Rng } from './math';
import { flickHitPoints, reactPoints, trackPoints } from './scoring';

/** Something the renderer and audio should react to. Rounds push these; the game drains them every frame. */
export type RoundEvent =
  | { type: 'spawn'; x: number; y: number; r: number }
  | { type: 'hit'; x: number; y: number; points: number; ms: number }
  | { type: 'miss'; x: number; y: number; points: number }
  | { type: 'expire'; x: number; y: number }
  | { type: 'lock' }
  | { type: 'unlock' }
  | { type: 'flash' }
  | { type: 'react'; ms: number; points: number }
  | { type: 'early'; points: number }
  | { type: 'slow' };

export type RoundKind = 'flick' | 'track' | 'react';

export interface Round {
  readonly kind: RoundKind;
  readonly durationMs: number | null;
  readonly startedAt: number;
  done: boolean;
  points: number;
  events: RoundEvent[];
  update(now: number): void;
  pointerMove(x: number, y: number, now: number): void;
  pointerDown(x: number, y: number, now: number): void;
}

// ---------------------------------------------------------------- Flick

export interface FlickTarget { x: number; y: number; r: number; spawnedAt: number }
export interface FlickStats { hits: number; misses: number; expired: number; avgHitMs: number; accuracy: number; points: number }

/** One target at a time, each far from the last: snap to it and click. Faster hits score more. */
export class FlickRound implements Round {
  readonly kind = 'flick';
  readonly durationMs = TIMING.flickMs;
  done = false;
  points = 0;
  events: RoundEvent[] = [];
  target: FlickTarget | null = null;
  hits = 0;
  misses = 0;
  expired = 0;
  private hitMs: number[] = [];

  constructor(readonly startedAt: number, private rng: Rng) {
    this.spawn(startedAt, W / 2, H / 2);
  }

  progress(now: number) { return clamp((now - this.startedAt) / this.durationMs, 0, 1); }

  private spawn(now: number, fromX: number, fromY: number) {
    const r = lerp(FLICK.radiusStart, FLICK.radiusEnd, this.progress(now));
    let x = 0, y = 0;
    for (let tries = 0; tries < 40; tries++) {
      x = this.rng.range(FIELD.x0 + r, FIELD.x1 - r);
      y = this.rng.range(FIELD.y0 + r, FIELD.y1 - r);
      if (dist(x, y, fromX, fromY) >= FLICK.minJump) break;
    }
    this.target = { x, y, r, spawnedAt: now };
    this.events.push({ type: 'spawn', x, y, r });
  }

  update(now: number) {
    if (this.done) return;
    if (now - this.startedAt >= this.durationMs) { this.done = true; this.target = null; return; }
    const t = this.target;
    if (t && now - t.spawnedAt > FLICK.lifeMs) {
      this.expired++;
      this.events.push({ type: 'expire', x: t.x, y: t.y });
      this.spawn(now, t.x, t.y);
    }
  }

  pointerMove() { /* flicking only cares about clicks */ }

  pointerDown(x: number, y: number, now: number) {
    if (this.done || !this.target) return;
    const t = this.target;
    if (dist(x, y, t.x, t.y) <= t.r) {
      const ms = now - t.spawnedAt;
      const points = flickHitPoints(ms);
      this.hits++;
      this.hitMs.push(ms);
      this.points += points;
      this.events.push({ type: 'hit', x: t.x, y: t.y, points, ms });
      this.spawn(now, t.x, t.y);
    } else {
      this.misses++;
      this.points = Math.max(0, this.points - FLICK.missPenalty);
      this.events.push({ type: 'miss', x, y, points: -FLICK.missPenalty });
    }
  }

  stats(): FlickStats {
    const shots = this.hits + this.misses;
    return {
      hits: this.hits, misses: this.misses, expired: this.expired,
      avgHitMs: this.hitMs.length ? Math.round(this.hitMs.reduce((a, b) => a + b, 0) / this.hitMs.length) : 0,
      accuracy: shots ? this.hits / shots : 0,
      points: this.points,
    };
  }
}

// ---------------------------------------------------------------- Track

export interface TrackStats { onTargetShare: number; longestLockMs: number; points: number }

/**
 * A glider drifts across the sky on a smooth, ever-changing path that speeds up over time.
 * Keep the cursor on it. The path is a sum of slow sine waves with random phases, so it never repeats.
 */
export class TrackRound implements Round {
  readonly kind = 'track';
  readonly durationMs = TIMING.trackMs;
  done = false;
  points = 0;
  events: RoundEvent[] = [];
  x = W / 2;
  y = H / 2;
  r: number = TRACK.radiusStart;
  heading = 0;
  locked = false;
  onTargetMs = 0;
  countedMs = 0;
  longestLockMs = 0;
  private lockStart = 0;
  private px = W / 2;
  private py = H / 2;
  private last: number;
  private waves: { ax: number; fx: number; px: number; ay: number; fy: number; py: number }[];
  private phase = 0;

  constructor(readonly startedAt: number, rng: Rng) {
    this.last = startedAt;
    this.waves = [0, 1, 2].map((i) => ({
      ax: rng.range(0.45, 1) / (i + 1), fx: rng.range(0.6, 1.1) * (i + 1), px: rng.range(0, Math.PI * 2),
      ay: rng.range(0.45, 1) / (i + 1), fy: rng.range(0.7, 1.2) * (i + 1), py: rng.range(0, Math.PI * 2),
    }));
    this.place(0);
  }

  progress(now: number) { return clamp((now - this.startedAt) / this.durationMs, 0, 1); }

  private place(phase: number) {
    const norm = this.waves.reduce((s, w) => s + w.ax, 0);
    const normY = this.waves.reduce((s, w) => s + w.ay, 0);
    let ox = 0, oy = 0;
    for (const w of this.waves) {
      ox += w.ax * Math.sin(phase * w.fx + w.px);
      oy += w.ay * Math.sin(phase * w.fy + w.py);
    }
    const cx = (FIELD.x0 + FIELD.x1) / 2, cy = (FIELD.y0 + FIELD.y1) / 2;
    const hx = (FIELD.x1 - FIELD.x0) / 2 - this.r, hy = (FIELD.y1 - FIELD.y0) / 2 - this.r;
    const nx = cx + (ox / norm) * hx, ny = cy + (oy / normY) * hy;
    if (nx !== this.x || ny !== this.y) this.heading = Math.atan2(ny - this.y, nx - this.x);
    this.x = nx; this.y = ny;
  }

  update(now: number) {
    if (this.done) return;
    const dt = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    const p = this.progress(now);
    this.r = lerp(TRACK.radiusStart, TRACK.radiusEnd, p);
    // Speed ramps from calm to quick; phase is integrated so speed changes never make the glider jump.
    this.phase += (dt / 1000) * lerp(TRACK.speedStart, TRACK.speedEnd, p);
    this.place(this.phase);

    const elapsed = now - this.startedAt;
    const on = dist(this.px, this.py, this.x, this.y) <= this.r;
    if (elapsed > TIMING.trackGraceMs) {
      this.countedMs += dt;
      if (on) this.onTargetMs += dt;
    }
    if (on && !this.locked) { this.locked = true; this.lockStart = now; this.events.push({ type: 'lock' }); }
    if (!on && this.locked) { this.locked = false; this.events.push({ type: 'unlock' }); }
    if (this.locked) this.longestLockMs = Math.max(this.longestLockMs, now - this.lockStart);
    this.points = trackPoints(this.share());
    if (elapsed >= this.durationMs) { this.done = true; if (this.locked) { this.locked = false; this.events.push({ type: 'unlock' }); } }
  }

  share() { return this.countedMs > 0 ? this.onTargetMs / this.countedMs : 0; }

  pointerMove(x: number, y: number) { this.px = x; this.py = y; }
  pointerDown(x: number, y: number) { this.px = x; this.py = y; }

  stats(): TrackStats { return { onTargetShare: this.share(), longestLockMs: Math.round(this.longestLockMs), points: this.points }; }
}

// ---------------------------------------------------------------- React

export type ReactPhase = 'wait' | 'flash' | 'show';
export interface ReactStats { times: number[]; bestMs: number | null; medianMs: number | null; early: number; missed: number; points: number }

/** Wait in the dark. When the sky flashes, click. Clicking before the flash costs points and restarts the wait. */
export class ReactRound implements Round {
  readonly kind = 'react';
  readonly durationMs = null;
  done = false;
  points = 0;
  events: RoundEvent[] = [];
  phase: ReactPhase = 'wait';
  trial = 0;
  times: (number | null)[] = [];
  early = 0;
  lastMs: number | null = null;
  lastWasEarly = false;
  private earlyThisTrial = 0;
  private flashAt = 0;
  private phaseAt: number;

  constructor(readonly startedAt: number, private rng: Rng) {
    this.phaseAt = startedAt;
    this.scheduleFlash(startedAt);
  }

  private scheduleFlash(now: number) {
    this.phase = 'wait';
    this.phaseAt = now;
    this.flashAt = now + this.rng.range(TIMING.reactMinDelayMs, TIMING.reactMaxDelayMs);
  }

  private finishTrial(now: number, ms: number | null) {
    this.times.push(ms);
    this.lastMs = ms;
    this.trial++;
    this.earlyThisTrial = 0;
    this.phase = 'show';
    this.phaseAt = now;
  }

  update(now: number) {
    if (this.done) return;
    if (this.phase === 'wait' && now >= this.flashAt) {
      // Time the reaction from the frame that actually shows the flash, not from when it was scheduled,
      // so a slow frame never makes a player look slower than they are.
      this.flashAt = now;
      this.phase = 'flash';
      this.phaseAt = now;
      this.events.push({ type: 'flash' });
    } else if (this.phase === 'flash' && now - this.flashAt > TIMING.reactTimeoutMs) {
      this.events.push({ type: 'slow' });
      this.finishTrial(now, null);
    } else if (this.phase === 'show' && now - this.phaseAt >= TIMING.reactShowMs) {
      if (this.trial >= TIMING.reactTrials) this.done = true;
      else { this.lastWasEarly = false; this.scheduleFlash(now); }
    }
  }

  /** How long the current flash has been lit, for drawing. */
  flashAge(now: number) { return this.phase === 'flash' ? now - this.flashAt : 0; }
  phaseAge(now: number) { return now - this.phaseAt; }

  pointerMove() { /* reaction only cares about clicks */ }

  pointerDown(_x: number, _y: number, now: number) {
    if (this.done) return;
    if (this.phase === 'wait') {
      this.early++;
      this.earlyThisTrial++;
      this.lastWasEarly = true;
      this.points = Math.max(0, this.points - REACT.earlyPenalty);
      this.events.push({ type: 'early', points: -REACT.earlyPenalty });
      if (this.earlyThisTrial > TIMING.reactMaxEarly) this.finishTrial(now, null);
      else this.scheduleFlash(now);
    } else if (this.phase === 'flash') {
      const ms = Math.max(0, Math.round(now - this.flashAt));
      const points = reactPoints(ms);
      this.points += points;
      this.events.push({ type: 'react', ms, points });
      this.finishTrial(now, ms);
    }
  }

  stats(): ReactStats {
    const valid = this.times.filter((t): t is number => t !== null);
    return {
      times: valid,
      bestMs: valid.length ? Math.min(...valid) : null,
      medianMs: valid.length ? Math.round(median(valid)) : null,
      early: this.early,
      missed: this.times.length - valid.length,
      points: this.points,
    };
  }
}
