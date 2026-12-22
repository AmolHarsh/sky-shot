import { Leaderboard, MemoryStorage } from '../src/booth/leaderboard';

describe('Leaderboard', () => {
  it('saves and reloads a score’s best skill', () => {
    const storage = new MemoryStorage();
    const now = 1_767_000_000_000;
    const board = new Leaderboard(storage, () => now);

    board.add({
      initials: 'ABC', score: 1200, tier: 'Cumulus', best: 'track',
      flickAccuracy: 0.6, flickAvgMs: 480, trackShare: 0.8,
      reactBestMs: 220, reactMedianMs: 260,
    });

    const reloaded = new Leaderboard(storage, () => now);
    expect(reloaded.today()[0].best).toBe('track');
  });
});