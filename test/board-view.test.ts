import type { BoardSource } from '../src/booth/board-source';
import { buildBoardView } from '../src/booth/board-view';
import type { BoothStatus, ScoreEntry } from '../src/booth/types';

const entry = (overrides: Partial<ScoreEntry> = {}): ScoreEntry => ({
  id: 'score-1', initials: 'AAA', score: 1000, tier: 'Cumulus',
  flickAccuracy: 0.7, flickAvgMs: 500, trackShare: 0.6,
  reactBestMs: 250, reactMedianMs: 300, at: 10_000, day: '2026-01-01',
  ...overrides,
});

function source(entries: ScoreEntry[] = [], options: {
  playersToday?: number;
  fastest?: ScoreEntry;
  best?: ScoreEntry;
} = {}): BoardSource {
  return {
    today: (limit = 10) => entries.slice(0, limit),
    playersToday: () => options.playersToday ?? entries.length,
    preview: () => ({ rank: 1, of: entries.length, beatShare: 1 }),
    bestReactionToday: () => options.fastest,
    allTimeBest: () => options.best,
  };
}

describe('buildBoardView', () => {
  it('shows an empty day without side facts when there are no scores', () => {
    expect(buildBoardView(source(), null, 20_000)).toEqual({
      rows: [], nowPlaying: null, playersToday: 0,
      fastestReaction: null, allTimeBest: null,
    });
  });

  it('keeps leaderboard order for tied scores and limits rows to ten', () => {
    const entries = Array.from({ length: 11 }, (_, i) => entry({ id: `score-${i}`, initials: `A${i}A`, score: 1000 }));
    const view = buildBoardView(source(entries), null, 20_000);

    expect(view.rows).toHaveLength(10);
    expect(view.rows.map((row) => row.initials)).toEqual(entries.slice(0, 10).map((score) => score.initials));
    expect(view.rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('labels each row with its strongest skill and preserves tier and score', () => {
    const view = buildBoardView(source([
      entry({ initials: 'AIM', flickAccuracy: 1, flickAvgMs: 320, trackShare: 0.2, reactMedianMs: 500, tier: 'Cirrus', score: 3200 }),
      entry({ id: 'track', initials: 'TRK', flickAccuracy: 0.5, trackShare: 0.95, reactMedianMs: 400 }),
      entry({ id: 'react', initials: 'RXT', flickAccuracy: 0.5, trackShare: 0.5, reactMedianMs: 180 }),
    ]), null, 20_000);

    expect(view.rows.map(({ initials, tier, score, bestSkill }) => ({ initials, tier, score, bestSkill }))).toEqual([
      { initials: 'AIM', tier: 'Cirrus', score: 3200, bestSkill: 'Flick' },
      { initials: 'TRK', tier: 'Cumulus', score: 1000, bestSkill: 'Track' },
      { initials: 'RXT', tier: 'Cumulus', score: 1000, bestSkill: 'React' },
    ]);
  });

  it('uses the saved best skill instead of estimating it from stats', () => {
    const view = buildBoardView(source([
      entry({ best: 'flick', flickAccuracy: 0.1, flickAvgMs: 1000, trackShare: 0.1, reactMedianMs: 100 }),
    ]), null, 20_000);

    expect(view.rows[0].bestSkill).toBe('Flick');
  });

  it('marks a score as new for up to eight seconds, but not before it was saved', () => {
    const view = buildBoardView(source([
      entry({ id: 'newest', initials: 'NEW', at: 12_000 }),
      entry({ id: 'edge', initials: 'EDG', at: 5_000 }),
      entry({ id: 'old', initials: 'OLD', at: 4_999 }),
      entry({ id: 'future', initials: 'FTR', at: 13_001 }),
    ]), null, 13_000);

    expect(view.rows.map(({ initials, isNew }) => [initials, isNew])).toEqual([
      ['NEW', true], ['EDG', true], ['OLD', false], ['FTR', false],
    ]);
  });

  it('formats a fresh playing status with a one-based round number and grouped score', () => {
    const status: BoothStatus = { phase: 'play', round: 'track', roundIndex: 1, score: 1240, at: 20_000 };

    expect(buildBoardView(source(), status, 25_000).nowPlaying).toBe('Round 2 of 3 · Track · 1,240');
  });

  it('shows the upcoming round during intro', () => {
    const status: BoothStatus = { phase: 'intro', round: 'flick', roundIndex: 0, score: 0, at: 20_000 };

    expect(buildBoardView(source(), status, 25_000).nowPlaying).toBe('Get ready · Round 1 of 3 · Flick');
  });

  it('shows score-card status during results', () => {
    const status: BoothStatus = { phase: 'results', round: 'react', roundIndex: 2, score: 3960, at: 20_000 };

    expect(buildBoardView(source(), status, 25_000).nowPlaying).toBe('Score card · 3,960');
  });

  it('shows just-finished status after saving', () => {
    const status: BoothStatus = { phase: 'saved', round: 'react', roundIndex: 2, score: 3960, at: 20_000 };

    expect(buildBoardView(source(), status, 25_000).nowPlaying).toBe('Just finished · 3,960');
  });

  it('shows idle for an old status or the attract phase', () => {
    const status: BoothStatus = { phase: 'play', round: 'react', roundIndex: 2, score: 99, at: 10_000 };
    const attract: BoothStatus = { ...status, phase: 'attract', at: 20_000 };

    expect(buildBoardView(source(), status, 15_001).nowPlaying).toBeNull();
    expect(buildBoardView(source(), attract, 20_000).nowPlaying).toBeNull();
  });

  it('includes today’s player count, fastest reaction and all-time best', () => {
    const fastest = entry({ initials: 'FAST', reactBestMs: 161 });
    const best = entry({ initials: 'BEST', score: 9900, tier: "Sky's the Limit" });
    const view = buildBoardView(source([], { playersToday: 27, fastest, best }), null, 20_000);

    expect(view).toMatchObject({
      playersToday: 27,
      fastestReaction: { initials: 'FAST', ms: 161 },
      allTimeBest: { initials: 'BEST', score: 9900 },
    });
  });
});