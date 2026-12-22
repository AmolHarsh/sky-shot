import { TIMING } from '../src/config';
import { Session } from '../src/core/session';
import { tierFor } from '../src/core/scoring';
import { memorySaver, playRun, PLAYERS } from './helpers';

describe('Session: one full booth visit', () => {
  it('goes attract → three rounds → results → saved → attract, and stays under three minutes', () => {
    const saver = memorySaver();
    let seed = 1;
    const s = new Session({ save: saver.save, seed: () => seed++ }, 0);
    expect(s.phase).toBe('attract');
    const { result, t } = playRun(s, PLAYERS.average, 42, 0);
    expect(result).not.toBeNull();
    expect(t).toBeLessThan(180_000);
    expect(result!.total).toBe(result!.flick.points + result!.track.points + result!.react.points);
    s.typeLetter('c', t); s.typeLetter('9', t); s.typeLetter('x', t);
    s.submit(t);
    expect(saver.saved[0].initials).toBe('C9X');
    expect(s.phase).toBe('saved');
    s.update(t + TIMING.savedMs + 1);
    expect(s.phase).toBe('attract');
    expect(s.result).toBeNull();
  });

  it('resets for the next fan if a player walks away mid-run', () => {
    const s = new Session({ save: memorySaver().save, seed: () => 3 }, 0);
    s.pointerDown(0, 0, 0);
    expect(s.phase).toBe('intro');
    s.update(TIMING.roundIdleMs + 1);
    expect(s.phase).toBe('attract');
    expect(s.round).toBeNull();
  });

  it('returns to the attract screen without saving if nobody enters initials', () => {
    const saver = memorySaver();
    const s = new Session({ save: saver.save, seed: () => 5 }, 0);
    const { t } = playRun(s, PLAYERS.casual, 7, 0);
    s.update(t + TIMING.resultsIdleMs + 1);
    expect(s.phase).toBe('attract');
    expect(saver.saved).toHaveLength(0);
  });

  it('lets the next player start straight from the saved screen', () => {
    const s = new Session({ save: memorySaver().save, seed: () => 9 }, 0);
    const { t } = playRun(s, PLAYERS.average, 11, 0);
    s.submit(t);
    s.pointerDown(0, 0, t + 1500);
    expect(s.phase).toBe('intro');
    expect(s.roundIndex).toBe(0);
    expect(s.score).toBe(0);
  });
});

describe('Scoring balance (simulated players)', () => {
  const totals = (p: keyof typeof PLAYERS) => Array.from({ length: 12 }, (_, i) => {
    const s = new Session({ save: memorySaver().save, seed: () => 100 + i }, 0);
    return playRun(s, PLAYERS[p], 500 + i, 0).result!.total;
  });
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('ranks players in the expected order and spreads them across the sky ladder', () => {
    const casual = avg(totals('casual')), average = avg(totals('average')), strong = avg(totals('strong'));
    expect(casual).toBeLessThan(average);
    expect(average).toBeLessThan(strong);
    expect(tierFor(casual).index).toBeLessThanOrEqual(1);
    expect(['Stratus', 'Cirrus']).toContain(tierFor(average).name);
    expect(tierFor(strong).index).toBeGreaterThanOrEqual(3);
  });
});

describe('Booth soak: 1,000 players in a row', () => {
  it('keeps every run independent and the session clean between players', () => {
    const saver = memorySaver();
    let seed = 1;
    const s = new Session({ save: saver.save, seed: () => seed++ }, 0);
    const profiles = Object.values(PLAYERS);
    let t = 0;
    for (let i = 0; i < 1000; i++) {
      const run = playRun(s, profiles[i % profiles.length], i, t);
      t = run.t;
      expect(run.result).not.toBeNull();
      s.submit(t);
      t += TIMING.savedMs + 10;
      s.update(t);
      expect(s.phase).toBe('attract');
      expect(s.round).toBeNull();
      expect(s.score).toBe(0);
      expect(s.events.length).toBeLessThan(10);
    }
    expect(saver.saved).toHaveLength(1000);
    expect(s.runsFinished).toBe(1000);
  });
});
