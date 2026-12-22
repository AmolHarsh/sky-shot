/** One saved run, as stored on the booth PC and shown on the leaderboard. No personal data: three initials only. */
export interface ScoreEntry {
  id: string;
  initials: string;
  score: number;
  tier: string;
  best?: 'flick' | 'track' | 'react';
  flickAccuracy: number;   // 0..1
  flickAvgMs: number;      // average time to hit a flick target
  trackShare: number;      // 0..1 of the tracking round on target
  reactBestMs: number | null;
  reactMedianMs: number | null;
  at: number;              // epoch ms
  day: string;             // local calendar day, YYYY-MM-DD: the board resets every day
}

export type NewScore = Omit<ScoreEntry, 'id' | 'day' | 'at'> & { at?: number };

/** The subset of window.localStorage the leaderboard needs, so tests can pass an in-memory fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Live status the game window shares with the second-screen leaderboard. */
export interface BoothStatus {
  phase: 'attract' | 'intro' | 'play' | 'results' | 'saved';
  round?: 'flick' | 'track' | 'react';
  roundIndex?: number;
  score?: number;
  at: number;
}
