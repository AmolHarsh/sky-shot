import { Leaderboard, MemoryStorage } from '../src/booth/leaderboard';
import type { ScoreEntry } from '../src/booth/types';

const score = (initials: string, value: number, at: number, overrides: Partial<ScoreEntry> = {}) => ({
  initials, score: value, tier: 'Cumulus', flickAccuracy: 0.6, flickAvgMs: 480,
  trackShare: 0.8, reactBestMs: 220, reactMedianMs: 260, at, ...overrides,
});

function parseCSV(csv: string): string[][] {
  const rows: string[][] = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') { rows[rows.length - 1].push(field); field = ''; }
    else if (char === '\n') { rows[rows.length - 1].push(field); field = ''; rows.push([]); }
    else field += char;
  }
  if (field || rows[rows.length - 1].length) rows[rows.length - 1].push(field);
  return rows.filter((row) => row.length > 0);
}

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

  it('adds and ranks scores, with preview available before saving', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const board = new Leaderboard(new MemoryStorage(), () => now);
    board.add(score('AAA', 900, now - 2_000));

    expect(board.preview(800)).toEqual({ rank: 2, of: 1, beatShare: 0 });
    expect(board.add(score('BBB', 1000, now - 1_000))).toMatchObject({
      rankToday: 1, playersToday: 2, beatShare: 1,
    });
    expect(board.today().map(({ initials }) => initials)).toEqual(['BBB', 'AAA']);
  });

  it('ranks tied scores after the earlier score', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const board = new Leaderboard(new MemoryStorage(), () => now);
    board.add(score('EAR', 1000, now - 2_000));

    const result = board.add(score('LAT', 1000, now - 1_000));

    expect(result.rankToday).toBe(2);
    expect(board.today().map(({ initials }) => initials)).toEqual(['EAR', 'LAT']);
  });

  it('rolls today’s board over at local midnight', () => {
    let now = new Date(2026, 5, 15, 23, 59).getTime();
    const board = new Leaderboard(new MemoryStorage(), () => now);
    board.add(score('OLD', 1000, now));

    now = new Date(2026, 5, 16, 0, 1).getTime();

    expect(board.today()).toEqual([]);
    expect(board.all()).toHaveLength(1);
    expect(board.playersToday()).toBe(0);
  });

  it('backs up corrupt JSON and starts with an empty board', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const storage = new MemoryStorage();
    storage.setItem('skyshot.v1.scores', '{not valid');

    const board = new Leaderboard(storage, () => now);

    expect(board.all()).toEqual([]);
    expect(storage.getItem(`skyshot.v1.scores.corrupt.${now}`)).toBe('{not valid');
    expect(JSON.parse(storage.getItem('skyshot.v1.scores')!)).toEqual([]);
  });

  it('drops the oldest half and retries when storage is full', () => {
    class FullOnceStorage extends MemoryStorage {
      failNextWrite = false;
      override setItem(key: string, value: string) {
        if (this.failNextWrite) {
          this.failNextWrite = false;
          throw new Error('quota exceeded');
        }
        super.setItem(key, value);
      }
    }
    const now = new Date(2026, 5, 15, 12).getTime();
    const storage = new FullOnceStorage();
    const board = new Leaderboard(storage, () => now);
    ['AAA', 'BBB', 'CCC', 'DDD'].forEach((initials, i) => board.add(score(initials, i, now - 4_000 + i * 1_000)));
    storage.failNextWrite = true;

    board.add(score('EEE', 5, now));

    expect(board.all().map(({ initials }) => initials)).toEqual(['CCC', 'DDD', 'EEE']);
    expect(JSON.parse(storage.getItem('skyshot.v1.scores')!).map((entry: ScoreEntry) => entry.initials)).toEqual(['CCC', 'DDD', 'EEE']);
  });

  it('keeps no more than 5,000 entries, dropping the oldest', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const storage = new MemoryStorage();
    const entries = Array.from({ length: 5_000 }, (_, i) => ({
      id: `entry-${i}`, ...score('AAA', i, now - 5_000 + i), day: '2026-06-15',
    }));
    storage.setItem('skyshot.v1.scores', JSON.stringify(entries));
    const board = new Leaderboard(storage, () => now);

    board.add(score('NEW', 5000, now));

    expect(board.all()).toHaveLength(5_000);
    expect(board.all()[0].id).not.toBe('entry-0');
    expect(board.all().at(-1)?.initials).toBe('NEW');
  });

  it('clears only the requested day and returns the removed count', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const board = new Leaderboard(new MemoryStorage(), () => now);
    board.add(score('TOD', 1000, now));
    board.add(score('OLD', 900, new Date(2026, 5, 14, 12).getTime()));

    expect(board.clearDay()).toBe(1);
    expect(board.all().map(({ initials }) => initials)).toEqual(['OLD']);
  });

  it('exports all scores as escaped CSV with best_skill and empty legacy values', () => {
    const now = new Date(2026, 5, 15, 12).getTime();
    const storage = new MemoryStorage();
    const legacy = { id: 'legacy', ...score('OLD', 900, now - 100, { tier: 'Cloud, "One"\nTwo' }), day: '2026-06-15' };
    storage.setItem('skyshot.v1.scores', JSON.stringify([legacy]));
    const board = new Leaderboard(storage, () => now);
    board.add(score('NEW', 1000, now, { best: 'react' }));

    const rows = parseCSV(board.toCSV());

    expect(rows[0]).toEqual(['day', 'time', 'initials', 'score', 'tier', 'best_skill', 'flick_accuracy_pct', 'flick_avg_ms', 'track_on_target_pct', 'react_best_ms', 'react_median_ms']);
    expect(rows[1][4]).toBe('Cloud, "One"\nTwo');
    expect(rows[1][5]).toBe('');
    expect(rows[2][5]).toBe('react');
  });
});