import { TIMING } from '../config';
import { makeRng } from './math';
import { FlickRound, ReactRound, TrackRound, type FlickStats, type ReactStats, type Round, type RoundEvent, type RoundKind, type TrackStats } from './rounds';
import { tierFor } from './scoring';
import { cleanInitials, LETTERS } from './initials';

export type Phase = 'attract' | 'intro' | 'play' | 'results' | 'saved';
export const ROUND_ORDER: RoundKind[] = ['flick', 'track', 'react'];

export interface RunResult {
  total: number;
  tier: string;
  flick: FlickStats;
  track: TrackStats;
  react: ReactStats;
  finishedAt: number;
}

/** What the leaderboard tells us after a save, for the "You're #3 today" screen. */
export interface SaveOutcome { rankToday: number; playersToday: number; beatShare: number; isTopToday: boolean }

export type SessionEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'roundStart'; kind: RoundKind; index: number }
  | { type: 'roundEnd'; kind: RoundKind; points: number }
  | { type: 'round'; event: RoundEvent }
  | { type: 'abandoned' }
  | { type: 'saved'; initials: string; outcome: SaveOutcome };

export interface SessionDeps {
  /** Persist a finished run. Kept outside the session so the core stays testable and storage-free. */
  save(result: RunResult, initials: string): SaveOutcome;
  /** Seed per run; tests pass fixed seeds, the booth uses the clock. */
  seed?(): number;
}

/**
 * One booth visit, from the attract screen through three rounds to the score card and back.
 * Every run builds fresh round objects, so nothing carries over from one player to the next.
 */
export class Session {
  phase: Phase = 'attract';
  phaseAt: number;
  roundIndex = 0;
  round: Round | null = null;
  flick: FlickStats | null = null;
  track: TrackStats | null = null;
  react: ReactStats | null = null;
  result: RunResult | null = null;
  saveOutcome: SaveOutcome | null = null;
  savedInitials = '';
  initials: string[] = ['A', 'A', 'A'];
  slot = 0;
  lastInputAt: number;
  runsStarted = 0;
  runsFinished = 0;
  events: SessionEvent[] = [];
  private seedCounter = 0;

  constructor(private deps: SessionDeps, now: number) {
    this.phaseAt = now;
    this.lastInputAt = now;
  }

  get kind(): RoundKind { return ROUND_ORDER[this.roundIndex]; }

  /** Live score of the run so far. */
  get score(): number {
    const done = (this.flick?.points ?? 0) + (this.track?.points ?? 0) + (this.react?.points ?? 0);
    return done + (this.phase === 'play' && this.round ? this.round.points : 0);
  }

  private setPhase(phase: Phase, now: number) {
    this.phase = phase;
    this.phaseAt = now;
    this.events.push({ type: 'phase', phase });
  }

  /** Back to a clean attract screen. Called after a save, on idle timeout, or by staff. */
  reset(now: number) {
    this.round = null;
    this.roundIndex = 0;
    this.flick = this.track = this.react = null;
    this.result = null;
    this.saveOutcome = null;
    this.savedInitials = '';
    this.initials = ['A', 'A', 'A'];
    this.slot = 0;
    this.lastInputAt = now;
    this.setPhase('attract', now);
  }

  start(now: number) {
    if (this.phase !== 'attract') return;
    this.reset(now);
    this.runsStarted++;
    this.roundIndex = 0;
    this.setPhase('intro', now);
  }

  private nextSeed() {
    return this.deps.seed ? this.deps.seed() : (Date.now() ^ (++this.seedCounter * 0x9e3779b1)) >>> 0;
  }

  private beginRound(now: number) {
    const rng = makeRng(this.nextSeed());
    const kind = this.kind;
    this.round = kind === 'flick' ? new FlickRound(now, rng) : kind === 'track' ? new TrackRound(now, rng) : new ReactRound(now, rng);
    this.events.push({ type: 'roundStart', kind, index: this.roundIndex });
    this.setPhase('play', now);
  }

  private endRound(now: number) {
    const r = this.round;
    if (!r) return;
    if (r instanceof FlickRound) this.flick = r.stats();
    else if (r instanceof TrackRound) this.track = r.stats();
    else if (r instanceof ReactRound) this.react = r.stats();
    this.events.push({ type: 'roundEnd', kind: r.kind, points: r.points });
    this.round = null;
    if (this.roundIndex < ROUND_ORDER.length - 1) {
      this.roundIndex++;
      this.setPhase('intro', now);
    } else {
      const total = this.score;
      this.result = { total, tier: tierFor(total).name, flick: this.flick!, track: this.track!, react: this.react!, finishedAt: now };
      this.runsFinished++;
      this.lastInputAt = now;
      this.setPhase('results', now);
    }
  }

  update(now: number) {
    switch (this.phase) {
      case 'intro':
        if (now - this.lastInputAt > TIMING.roundIdleMs) return this.abandon(now);
        if (now - this.phaseAt >= TIMING.introMs) this.beginRound(now);
        break;
      case 'play': {
        if (now - this.lastInputAt > TIMING.roundIdleMs) return this.abandon(now);
        const r = this.round!;
        r.update(now);
        this.drain();
        if (r.done) this.endRound(now);
        break;
      }
      case 'results':
        if (now - this.lastInputAt > TIMING.resultsIdleMs) this.reset(now);
        break;
      case 'saved':
        if (now - this.phaseAt >= TIMING.savedMs) this.reset(now);
        break;
    }
  }

  private abandon(now: number) {
    this.events.push({ type: 'abandoned' });
    this.reset(now);
  }

  private drain() {
    const r = this.round;
    if (!r || r.events.length === 0) return;
    for (const event of r.events) this.events.push({ type: 'round', event });
    r.events.length = 0;
  }

  pointerMove(x: number, y: number, now: number) {
    this.lastInputAt = now;
    if (this.phase === 'play') this.round?.pointerMove(x, y, now);
  }

  pointerDown(x: number, y: number, now: number) {
    this.lastInputAt = now;
    if (this.phase === 'attract') return this.start(now);
    // The next fan in line can start straight from the "score saved" screen (after a short pause, so a double-click doesn't skip it).
    if (this.phase === 'saved' && now - this.phaseAt > 1200) { this.reset(now); return this.start(now); }
    if (this.phase === 'play' && this.round) {
      this.round.pointerDown(x, y, now);
      this.drain();
    }
  }

  // ---- initials (results screen)

  cycleLetter(slot: number, dir: 1 | -1, now: number) {
    if (this.phase !== 'results') return;
    this.lastInputAt = now;
    const i = LETTERS.indexOf(this.initials[slot]);
    this.initials[slot] = LETTERS[(i + dir + LETTERS.length) % LETTERS.length];
    this.slot = slot;
  }

  typeLetter(ch: string, now: number) {
    if (this.phase !== 'results') return;
    const c = ch.toUpperCase();
    if (!LETTERS.includes(c)) return;
    this.lastInputAt = now;
    this.initials[this.slot] = c;
    this.slot = Math.min(2, this.slot + 1);
  }

  backspace(now: number) {
    if (this.phase !== 'results') return;
    this.lastInputAt = now;
    this.slot = Math.max(0, this.slot - 1);
  }

  submit(now: number) {
    if (this.phase !== 'results' || !this.result) return;
    const initials = cleanInitials(this.initials.join(''));
    this.saveOutcome = this.deps.save(this.result, initials);
    this.savedInitials = initials;
    this.events.push({ type: 'saved', initials, outcome: this.saveOutcome });
    this.setPhase('saved', now);
  }
}
