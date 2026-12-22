import type { BoardSource } from './board-source';
import type { NewScore, ScoreEntry, StorageLike } from './types';

export const STORAGE_KEY = 'skyshot.v1.scores';
const MAX_ENTRIES = 5000;

/** Local calendar day (booth time), so "today's" board resets at midnight where the event is. */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const byScore = (a: ScoreEntry, b: ScoreEntry) => b.score - a.score || a.at - b.at;

/**
 * The booth leaderboard. Lives entirely in the browser's local storage on the booth PC: no server, no Wi-Fi.
 * Survives page reloads and crashes, caps its size, and recovers from a corrupted store instead of breaking the game.
 */
export class Leaderboard implements BoardSource {
  private entries: ScoreEntry[] = [];

  constructor(private storage: StorageLike, private now: () => number = Date.now, private key = STORAGE_KEY) {
    this.reload();
  }

  /** Re-read from storage, e.g. when another window (the big screen, or the game) saved a score. */
  reload() {
    const raw = this.storage.getItem(this.key);
    if (!raw) { this.entries = []; return; }
    try {
      const parsed = JSON.parse(raw);
      this.entries = Array.isArray(parsed) ? parsed.filter(isEntry) : [];
    } catch {
      // Keep the unreadable data for a human to look at, then start clean so the booth keeps running.
      this.storage.setItem(`${this.key}.corrupt.${this.now()}`, raw);
      this.entries = [];
      this.persist();
    }
  }

  private persist() {
    if (this.entries.length > MAX_ENTRIES) this.entries = this.entries.slice(this.entries.length - MAX_ENTRIES);
    try {
      this.storage.setItem(this.key, JSON.stringify(this.entries));
    } catch {
      // Storage full: drop the oldest half and try once more.
      this.entries = this.entries.slice(Math.floor(this.entries.length / 2));
      try { this.storage.setItem(this.key, JSON.stringify(this.entries)); } catch { /* Keep this run usable if storage remains full. */ }
    }
  }

  add(score: NewScore): { entry: ScoreEntry; rankToday: number; playersToday: number; beatShare: number } {
    const at = score.at ?? this.now();
    const entry: ScoreEntry = { ...score, at, day: dayKey(at), id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
    const before = this.preview(entry.score);
    this.entries.push(entry);
    this.persist();
    const today = this.todayAll();
    return { entry, rankToday: today.indexOf(entry) + 1, playersToday: today.length, beatShare: before.beatShare };
  }

  private todayAll(): ScoreEntry[] {
    const d = dayKey(this.now());
    return this.entries.filter((e) => e.day === d).sort(byScore);
  }

  all(): ScoreEntry[] { return [...this.entries]; }
  today(limit = 10): ScoreEntry[] { return this.todayAll().slice(0, limit); }
  playersToday(): number { return this.todayAll().length; }

  preview(score: number) {
    const today = this.todayAll();
    const better = today.filter((e) => e.score >= score).length;
    const lower = today.filter((e) => e.score < score).length;
    return { rank: better + 1, of: today.length, beatShare: today.length ? lower / today.length : 1 };
  }

  bestReactionToday(): ScoreEntry | undefined {
    return this.todayAll().filter((e) => e.reactBestMs !== null).sort((a, b) => a.reactBestMs! - b.reactBestMs! || a.at - b.at)[0];
  }

  allTimeBest(): ScoreEntry | undefined { return [...this.entries].sort(byScore)[0]; }

  /** Staff action: wipe one day's scores (today by default). Returns how many were removed. */
  clearDay(day = dayKey(this.now())): number {
    const n = this.entries.length;
    this.entries = this.entries.filter((e) => e.day !== day);
    this.persist();
    return n - this.entries.length;
  }

  /** Every saved run as CSV, for the event team. */
  toCSV(entries: readonly ScoreEntry[] = this.entries): string {
    const head = ['day', 'time', 'initials', 'score', 'tier', 'best_skill', 'flick_accuracy_pct', 'flick_avg_ms', 'track_on_target_pct', 'react_best_ms', 'react_median_ms'];
    const rows = [...entries].sort((a, b) => a.at - b.at).map((e) => [
      e.day, new Date(e.at).toTimeString().slice(0, 8), e.initials, e.score, e.tier, e.best ?? '',
      Math.round(e.flickAccuracy * 100), e.flickAvgMs, Math.round(e.trackShare * 100), e.reactBestMs ?? '', e.reactMedianMs ?? '',
    ].map(csvValue).join(','));
    return [head.join(','), ...rows].join('\n') + '\n';
  }
}

function csvValue(value: string | number): string {
  const text = String(value);
  return (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
}

function isEntry(e: unknown): e is ScoreEntry {
  const x = e as ScoreEntry;
  return !!x && typeof x === 'object' && typeof x.initials === 'string' && typeof x.score === 'number' && Number.isFinite(x.score)
    && typeof x.at === 'number' && typeof x.day === 'string';
}

/** In-memory storage for tests and for browsers that block local storage (private windows). */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  keys() { return [...this.m.keys()]; }
}
