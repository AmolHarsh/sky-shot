import type { ScoreEntry } from './types';

/** What the game screens need to read from the leaderboard. Implemented by Leaderboard (src/booth/leaderboard.ts). */
export interface BoardSource {
  /** Today's best runs, highest score first; ties go to whoever set the score first. */
  today(limit?: number): ScoreEntry[];
  playersToday(): number;
  /** Where a score would land today, before it is saved: rank (1-based), out of how many, and the share of today's players it beats. */
  preview(score: number): { rank: number; of: number; beatShare: number };
  bestReactionToday(): ScoreEntry | undefined;
  allTimeBest(): ScoreEntry | undefined;
}
