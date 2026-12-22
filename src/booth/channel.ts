import { STORAGE_KEY } from './leaderboard';
import type { BoothStatus } from './types';

export type BoothMessage =
  | { type: 'scores' }
  | { type: 'status'; status: BoothStatus };

/**
 * Keeps the game window and the big-screen leaderboard window in step, on one PC, with no network.
 * Uses BroadcastChannel, and falls back to storage events (which also fire across windows of the same page).
 */
export class BoothChannel {
  private bc: BroadcastChannel | null = null;
  private handlers: ((m: BoothMessage) => void)[] = [];

  constructor() {
    try { this.bc = new BroadcastChannel('skyshot'); this.bc.onmessage = (e) => this.emit(e.data as BoothMessage); } catch { this.bc = null; }
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY) this.emit({ type: 'scores' });
      if (e.key === 'skyshot.v1.status' && e.newValue) {
        try { this.emit({ type: 'status', status: JSON.parse(e.newValue) }); } catch { /* ignore a half-written value */ }
      }
    });
  }

  on(h: (m: BoothMessage) => void) { this.handlers.push(h); }
  private emit(m: BoothMessage) { for (const h of this.handlers) h(m); }

  send(m: BoothMessage) {
    this.bc?.postMessage(m);
    if (m.type === 'status') {
      try { localStorage.setItem('skyshot.v1.status', JSON.stringify(m.status)); } catch { /* storage may be unavailable */ }
    }
  }
}
