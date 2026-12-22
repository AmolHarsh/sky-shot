import type { BoothChannel } from './channel';
import { Leaderboard, STORAGE_KEY } from './leaderboard';
import { estimateStorageBytes, formatElapsed } from './staff-metrics';
import { isStaffShortcut } from './staff-shortcut';
import type { StorageLike } from './types';
import type { Sound } from '../audio';

export interface StaffPanelOptions {
  board: Leaderboard;
  channel: BoothChannel;
  sound: Sound;
  storage: StorageLike;
  health(): { fps: number; uptimeMs: number; runsStarted: number; runsSaved: number };
  onOpenChange?(open: boolean, at: number): void;
}

/** Staff-only booth controls, opened from a shortcut or a touch hold in the top-left corner. */
export function createStaffPanel(options: StaffPanelOptions): { isOpen(): boolean } {
  const root = document.createElement('div');
  root.className = 'skyshot-staff';
  root.hidden = true;
  root.innerHTML = `
    <section class="skyshot-staff-card" role="dialog" aria-modal="true" aria-labelledby="skyshot-staff-title">
      <header><h2 id="skyshot-staff-title">Staff panel</h2><button type="button" data-close>Close</button></header>
      <h3>Booth health</h3>
      <dl class="skyshot-staff-health">
        <div><dt>Frame rate</dt><dd data-fps>—</dd></div>
        <div><dt>Page uptime</dt><dd data-uptime>—</dd></div>
        <div><dt>Runs started</dt><dd data-started>—</dd></div>
        <div><dt>Runs saved</dt><dd data-saved>—</dd></div>
        <div><dt>Scores stored</dt><dd data-count>—</dd></div>
        <div><dt>Score storage</dt><dd data-size>—</dd></div>
      </dl>
      <h3>Controls</h3>
      <div class="skyshot-staff-controls">
        <button type="button" data-sound></button>
        <button type="button" data-board>Open big-screen board</button>
        <button type="button" data-fullscreen></button>
        <button type="button" data-today>Download today’s scores (CSV)</button>
        <button type="button" data-all>Download all scores (CSV)</button>
        <button type="button" data-clear>Clear today’s board</button>
        <button type="button" data-cancel aria-hidden="true" tabindex="-1">Cancel</button>
      </div>
      <p class="skyshot-staff-message" data-message role="status" aria-live="polite"></p>
    </section>`;

  const style = document.createElement('style');
  style.textContent = `
    .skyshot-staff { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; background: rgba(2, 8, 24, .88); color: #f4f8ff; font: 18px/1.35 system-ui, sans-serif; user-select: text; -webkit-user-select: text; touch-action: auto; }
    .skyshot-staff[hidden] { display: none; }
    .skyshot-staff-card { width: min(760px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box; padding: 28px; border: 2px solid #65d9ff; border-radius: 16px; background: #071632; box-shadow: 0 16px 70px #000; }
    .skyshot-staff header { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
    .skyshot-staff h2 { margin: 0; font-size: 32px; }
    .skyshot-staff h3 { margin: 24px 0 10px; color: #9de8ff; font-size: 20px; }
    .skyshot-staff-health { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 24px; margin: 0; }
    .skyshot-staff-health div { display: flex; justify-content: space-between; gap: 16px; border-bottom: 1px solid #294064; padding: 7px 0; }
    .skyshot-staff-health dt { color: #c5d4ec; }
    .skyshot-staff-health dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
    .skyshot-staff-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .skyshot-staff button { min-height: 48px; padding: 9px 14px; border: 1px solid #78dfff; border-radius: 8px; background: #102b50; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    .skyshot-staff button:hover, .skyshot-staff button:focus-visible { background: #174875; outline: 3px solid #ffdf78; outline-offset: 2px; }
    .skyshot-staff [data-clear] { border-color: #ff9a91; }
    .skyshot-staff [data-cancel][aria-hidden="true"] { visibility: hidden; }
    .skyshot-staff-message { min-height: 1.4em; margin: 12px 0 0; color: #ffdf78; }
    @media (max-width: 600px) { .skyshot-staff-card { padding: 18px; } .skyshot-staff-health, .skyshot-staff-controls { grid-template-columns: 1fr; } }
  `;
  document.head.append(style);
  document.body.append(root);

  const closeButton = root.querySelector<HTMLButtonElement>('[data-close]')!;
  const soundButton = root.querySelector<HTMLButtonElement>('[data-sound]')!;
  const boardButton = root.querySelector<HTMLButtonElement>('[data-board]')!;
  const fullscreenButton = root.querySelector<HTMLButtonElement>('[data-fullscreen]')!;
  const todayButton = root.querySelector<HTMLButtonElement>('[data-today]')!;
  const allButton = root.querySelector<HTMLButtonElement>('[data-all]')!;
  const clearButton = root.querySelector<HTMLButtonElement>('[data-clear]')!;
  const cancelButton = root.querySelector<HTMLButtonElement>('[data-cancel]')!;
  const message = root.querySelector<HTMLParagraphElement>('[data-message]')!;
  let open = false;
  let previousFocus: HTMLElement | null = null;
  let clearConfirmation: number | null = null;

  const showMessage = (text: string) => { message.textContent = text; };
  const scoreCount = (n: number) => `${n} ${n === 1 ? 'score' : 'scores'}`;
  const setCancelVisible = (visible: boolean) => {
    cancelButton.setAttribute('aria-hidden', String(!visible));
    cancelButton.tabIndex = visible ? 0 : -1;
  };

  function refreshHealth() {
    const stats = options.health();
    root.querySelector('[data-fps]')!.textContent = `${Math.round(stats.fps)} FPS`;
    root.querySelector('[data-uptime]')!.textContent = formatElapsed(stats.uptimeMs);
    root.querySelector('[data-started]')!.textContent = String(stats.runsStarted);
    root.querySelector('[data-saved]')!.textContent = String(stats.runsSaved);
    root.querySelector('[data-count]')!.textContent = String(options.board.all().length);
    let scores: string | null = null;
    try { scores = options.storage.getItem(STORAGE_KEY); } catch { /* Storage may be unavailable. */ }
    root.querySelector('[data-size]')!.textContent = `~${estimateStorageBytes(scores).toLocaleString('en-US')} B`;
  }

  function updateSoundLabel() {
    soundButton.textContent = `Sound: ${options.sound.enabled ? 'On' : 'Off'}`;
  }

  function updateFullscreenLabel() {
    fullscreenButton.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    if (next) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      root.hidden = false;
      clearConfirmation = null;
      setCancelVisible(false);
      clearButton.textContent = 'Clear today’s board';
      showMessage('');
      refreshHealth();
      closeButton.focus();
    } else {
      root.hidden = true;
      if (previousFocus?.isConnected) previousFocus.focus();
      previousFocus = null;
    }
    options.onOpenChange?.(next, performance.now());
  }

  function downloadCsv(csv: string, name: string) {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  closeButton.addEventListener('click', () => setOpen(false));
  soundButton.addEventListener('click', () => {
    options.sound.setEnabled(!options.sound.enabled);
    updateSoundLabel();
  });
  boardButton.addEventListener('click', () => { window.open('?view=board', 'skyshot-board'); });
  fullscreenButton.addEventListener('click', () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => showMessage('Could not exit fullscreen.'));
    } else if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => showMessage('Fullscreen is not available here.'));
    } else showMessage('Fullscreen is not available here.');
  });
  todayButton.addEventListener('click', () => {
    downloadCsv(options.board.toCSV(options.board.today(Number.MAX_SAFE_INTEGER)), 'sky-shot-today.csv');
    showMessage('Today’s scores downloaded.');
  });
  allButton.addEventListener('click', () => {
    downloadCsv(options.board.toCSV(), 'sky-shot-all.csv');
    showMessage('All scores downloaded.');
  });
  clearButton.addEventListener('click', () => {
    if (clearConfirmation === null) {
      clearConfirmation = options.board.today(Number.MAX_SAFE_INTEGER).length;
      if (clearConfirmation === 0) {
        clearConfirmation = null;
        showMessage('There are no scores to clear.');
        return;
      }
      clearButton.textContent = `Yes, clear ${scoreCount(clearConfirmation)}`;
      setCancelVisible(true);
      showMessage('Confirm clearing today’s board.');
      return;
    }
    const removed = options.board.clearDay();
    options.channel.send({ type: 'scores' });
    clearConfirmation = null;
    clearButton.textContent = 'Clear today’s board';
    setCancelVisible(false);
    showMessage(`Cleared ${scoreCount(removed)}.`);
    refreshHealth();
  });
  cancelButton.addEventListener('click', () => {
    clearConfirmation = null;
    clearButton.textContent = 'Clear today’s board';
    setCancelVisible(false);
    showMessage('');
  });

  root.addEventListener('pointerdown', (event) => event.stopPropagation());
  root.addEventListener('pointermove', (event) => event.stopPropagation());
  root.addEventListener('click', (event) => event.stopPropagation());

  window.addEventListener('keydown', (event) => {
    if (!open && isStaffShortcut(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(true);
    } else if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(false);
    }
  }, true);

  let holdPointer: number | null = null;
  let holdX = 0;
  let holdY = 0;
  let holdTimer: number | undefined;
  const cancelHold = () => {
    if (holdTimer !== undefined) window.clearTimeout(holdTimer);
    holdTimer = undefined;
    holdPointer = null;
  };
  window.addEventListener('pointerdown', (event) => {
    if (open || event.pointerType !== 'touch' || event.clientX > 72 || event.clientY > 72) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    holdPointer = event.pointerId;
    holdX = event.clientX;
    holdY = event.clientY;
    holdTimer = window.setTimeout(() => {
      holdTimer = undefined;
      holdPointer = null;
      setOpen(true);
    }, 3000);
  }, true);
  window.addEventListener('pointermove', (event) => {
    if (holdPointer !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (Math.hypot(event.clientX - holdX, event.clientY - holdY) > 20) cancelHold();
  }, true);
  const finishHold = (event: PointerEvent) => {
    if (holdPointer !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelHold();
  };
  window.addEventListener('pointerup', finishHold, true);
  window.addEventListener('pointercancel', finishHold, true);

  document.addEventListener('fullscreenchange', updateFullscreenLabel);
  updateSoundLabel();
  updateFullscreenLabel();
  window.setInterval(() => { if (open) refreshHealth(); }, 1000);
  return { isOpen: () => open };
}