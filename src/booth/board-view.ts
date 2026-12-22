import { FLICK, REACT } from '../config';
import type { BoardSource } from './board-source';
import type { BoothStatus, ScoreEntry } from './types';

export interface BoardRow {
  rank: number;
  initials: string;
  score: number;
  tier: string;
  bestSkill: 'Flick' | 'Track' | 'React';
  isNew: boolean;
}

export interface BoardView {
  rows: BoardRow[];
  nowPlaying: string | null;
  playersToday: number;
  fastestReaction: { initials: string; ms: number } | null;
  allTimeBest: { initials: string; score: number } | null;
}

/** Prepare a display-only snapshot of the leaderboard and current booth activity. */
export function buildBoardView(board: BoardSource, status: BoothStatus | null, now: number): BoardView {
  const rows = board.today(10).map((entry: ScoreEntry, index): BoardRow => {
    const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
    const skills = [
      { name: 'Flick' as const, score: clamp01(entry.flickAccuracy) * clamp01((FLICK.slowMs - entry.flickAvgMs) / (FLICK.slowMs - FLICK.fastMs)) },
      { name: 'Track' as const, score: clamp01(entry.trackShare) },
      { name: 'React' as const, score: entry.reactMedianMs === null ? 0 : clamp01((REACT.slowMs - entry.reactMedianMs) / (REACT.slowMs - REACT.fastMs)) },
    ];
    const estimatedBestSkill = skills.reduce((best, skill) => skill.score > best.score ? skill : best).name;
    const bestSkill = entry.best ? ({ flick: 'Flick', track: 'Track', react: 'React' } as const)[entry.best] : estimatedBestSkill;
    const age = now - entry.at;

    return {
      rank: index + 1,
      initials: entry.initials,
      score: entry.score,
      tier: entry.tier,
      bestSkill,
      isNew: age >= 0 && age <= 8000,
    };
  });

  let nowPlaying: string | null = null;
  if (status && status.phase !== 'attract' && status.at <= now && now - status.at <= 5000) {
    const roundIndex = Math.max(0, Math.min(2, Math.trunc(status.roundIndex ?? 0)));
    const round = status.round ? ({ flick: 'Flick', track: 'Track', react: 'React' } as const)[status.round] : null;
    const score = Math.round(status.score ?? 0).toLocaleString('en-US');
    if (status.phase === 'intro') {
      const parts = ['Get ready', `Round ${roundIndex + 1} of 3`];
      if (round) parts.push(round);
      nowPlaying = parts.join(' · ');
    } else if (status.phase === 'play') {
      const parts = [`Round ${roundIndex + 1} of 3`];
      if (round) parts.push(round);
      parts.push(score);
      nowPlaying = parts.join(' · ');
    } else if (status.phase === 'results') {
      nowPlaying = `Score card · ${score}`;
    } else if (status.phase === 'saved') {
      nowPlaying = `Just finished · ${score}`;
    }
  }

  const fastest = board.bestReactionToday();
  const allTimeBest = board.allTimeBest();
  return {
    rows,
    nowPlaying,
    playersToday: board.playersToday(),
    fastestReaction: fastest && fastest.reactBestMs !== null ? { initials: fastest.initials, ms: fastest.reactBestMs } : null,
    allTimeBest: allTimeBest ? { initials: allTimeBest.initials, score: allTimeBest.score } : null,
  };
}