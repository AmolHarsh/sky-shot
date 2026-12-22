import { FlickRound, ReactRound, TrackRound } from '../src/core/rounds';
import { Session, type RunResult, type SaveOutcome } from '../src/core/session';
import { makeRng } from '../src/core/math';

export interface PlayerProfile {
  name: string;
  /** Time from a flick target appearing to the click, ms. */
  flickMs: [number, number];
  /** Chance a flick click misses the target. */
  flickMissRate: number;
  /** How closely the cursor follows the glider each step (0..1). */
  trackFollow: number;
  /** Cursor jitter while tracking, px. */
  trackJitter: number;
  /** Reaction time after the flash, ms. */
  reactMs: [number, number];
  /** Chance of clicking before the flash during a wait. */
  earlyRate: number;
}

export const PLAYERS: Record<string, PlayerProfile> = {
  casual: { name: 'casual fan', flickMs: [700, 1000], flickMissRate: 0.18, trackFollow: 0.08, trackJitter: 50, reactMs: [300, 400], earlyRate: 0.15 },
  average: { name: 'average player', flickMs: [550, 800], flickMissRate: 0.1, trackFollow: 0.12, trackJitter: 38, reactMs: [250, 330], earlyRate: 0.08 },
  strong: { name: 'strong player', flickMs: [400, 560], flickMissRate: 0.05, trackFollow: 0.2, trackJitter: 22, reactMs: [200, 260], earlyRate: 0.04 },
};

/**
 * Plays a whole run against the real Session on a simulated clock (8 ms steps), like a person at the booth would.
 * Returns the finished result, or null if the session was abandoned.
 */
export function playRun(session: Session, p: PlayerProfile, seed: number, t0: number): { result: RunResult | null; t: number } {
  const rng = makeRng(seed);
  let t = t0;
  let px = 960, py = 540;
  let nextFlickAt = 0;
  let reactClickAt: number | null = null;
  let earlyChecked = -1;
  session.pointerDown(px, py, t);
  const guard = t + 200_000;
  while (session.phase !== 'results' && session.phase !== 'attract' && t < guard) {
    t += 8;
    session.update(t);
    session.events.length = 0;
    const r = session.round;
    if (session.phase !== 'play' || !r) { session.pointerMove(px, py, t); continue; }
    if (r instanceof FlickRound && r.target) {
      if (nextFlickAt === 0) nextFlickAt = r.target.spawnedAt + rng.range(p.flickMs[0], p.flickMs[1]);
      if (t >= nextFlickAt) {
        const miss = rng.next() < p.flickMissRate;
        px = r.target.x + (miss ? r.target.r * 1.6 : rng.range(-0.5, 0.5) * r.target.r);
        py = r.target.y + (miss ? r.target.r * 1.6 : rng.range(-0.5, 0.5) * r.target.r);
        session.pointerDown(px, py, t);
        nextFlickAt = miss ? t + rng.range(120, 220) : 0;
      }
    } else if (r instanceof TrackRound) {
      px += (r.x - px) * p.trackFollow + rng.range(-1, 1) * p.trackJitter * 0.3;
      py += (r.y - py) * p.trackFollow + rng.range(-1, 1) * p.trackJitter * 0.3;
      session.pointerMove(px, py, t);
    } else if (r instanceof ReactRound) {
      if (r.phase === 'wait') {
        reactClickAt = null;
        const second = Math.floor(t / 1000);
        if (second !== earlyChecked) { earlyChecked = second; if (rng.next() < p.earlyRate) session.pointerDown(px, py, t); }
      } else if (r.phase === 'flash') {
        if (reactClickAt === null) reactClickAt = t + rng.range(p.reactMs[0], p.reactMs[1]);
        if (t >= reactClickAt) { session.pointerDown(px, py, t); reactClickAt = null; }
      }
    }
  }
  return { result: session.phase === 'results' ? session.result : null, t };
}

export function memorySaver() {
  const saved: { result: RunResult; initials: string }[] = [];
  return {
    saved,
    save(result: RunResult, initials: string): SaveOutcome {
      saved.push({ result, initials });
      return { rankToday: 1, playersToday: saved.length, beatShare: 1, isTopToday: true };
    },
  };
}
