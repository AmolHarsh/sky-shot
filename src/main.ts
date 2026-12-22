import { H, W } from './config';
import { Sound } from './audio';
import { BoothChannel } from './booth/channel';
import { buildBoardView } from './booth/board-view';
import { Leaderboard, MemoryStorage, STORAGE_KEY } from './booth/leaderboard';
import { createStaffPanel } from './booth/staff';
import { RollingFps } from './booth/staff-metrics';
import type { BoothStatus, StorageLike } from './booth/types';
import { coachTip } from './core/coach';
import { attractSlideAt } from './core/attract';
import { FlickRound, ReactRound, TrackRound } from './core/rounds';
import { Session, type SessionEvent } from './core/session';
import { Fx } from './render/fx';
import { drawBoard } from './render/board';
import { countdownValue, drawAttract, drawIntro, drawPlay, drawResults, drawSaved, type Frame } from './render/screens';
import { Sky, type Mood } from './render/sky';
import { C, Hits } from './render/ui';

// ------------------------------------------------------------------ canvas that fits any booth screen

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
let scale = 1, offX = 0, offY = 0, dpr = 1;

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  offX = (window.innerWidth - W * scale) / 2;
  offY = (window.innerHeight - H * scale) / 2;
}
window.addEventListener('resize', resize);
resize();

const toLogical = (cx: number, cy: number): [number, number] => [(cx - offX) / scale, (cy - offY) / scale];

function beginFrame() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#04102A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
}

// ------------------------------------------------------------------ booth storage, shared with the big screen

function pickStorage(): StorageLike {
  try {
    localStorage.setItem('skyshot.probe', '1');
    localStorage.removeItem('skyshot.probe');
    return localStorage;
  } catch {
    return new MemoryStorage();
  }
}
const storage = pickStorage();
const board = new Leaderboard(storage);
const channel = new BoothChannel();

// ------------------------------------------------------------------ game

export let session: Session;

function runBoardView() {
  board.reload();
  let status: BoothStatus | null = null;
  try {
    const stored = localStorage.getItem('skyshot.v1.status');
    if (stored) status = JSON.parse(stored) as BoothStatus;
  } catch { /* local storage may be unavailable or contain a partial status */ }

  channel.on((m) => {
    if (m.type === 'scores') board.reload();
    else status = m.status;
  });

  const boardSky = new Sky();
  boardSky.setMood('night');
  let last = performance.now();
  function boardFrame(now: number) {
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    beginFrame();
    const view = buildBoardView(board, status, Date.now());
    drawBoard(ctx, boardSky, view, now, dt);
    ctx.restore();
    canvas.style.cursor = 'default';
    requestAnimationFrame(boardFrame);
  }
  requestAnimationFrame(boardFrame);
}

const SOAK_MODE = import.meta.env.MODE === 'soak';
const SOAK_FRAME_BUFFER_SIZE = 65_536;

function runGame() {
  channel.on((m) => { if (m.type === 'scores') board.reload(); });

  const sound = new Sound();
  const openedAt = performance.now();
  const requestedScale = SOAK_MODE ? Number(new URLSearchParams(window.location.search).get('timeScale') ?? 1) : 1;
  const timeScale = SOAK_MODE && Number.isFinite(requestedScale) ? Math.min(32, Math.max(1, requestedScale)) : 1;
  const fps = new RollingFps();
  let runsSaved = 0;
  let pausedAt: number | null = null;
  let pausedFor = 0;
  const gameTime = SOAK_MODE
    ? (at: number) => openedAt + ((pausedAt === null ? at : pausedAt) - openedAt - pausedFor) * timeScale
    : (at: number) => pausedAt === null ? at - pausedFor : pausedAt - pausedFor;
  const sky = new Sky();
  const fx = new Fx();
  const hits = new Hits();
  const pointer = { x: W / 2, y: H / 2, seen: false };
  const frameWorkTimes = SOAK_MODE ? new Float32Array(SOAK_FRAME_BUFFER_SIZE) : null;
  let frameWorkCount = 0;

  session = new Session({
    save(result, initials) {
      const out = board.add({
        initials, score: result.total, tier: result.tier,
        best: coachTip(result).strongest,
        flickAccuracy: result.flick.accuracy, flickAvgMs: result.flick.avgHitMs,
        trackShare: result.track.onTargetShare,
        reactBestMs: result.react.bestMs, reactMedianMs: result.react.medianMs,
      });
      runsSaved++;
      channel.send({ type: 'scores' });
      return { rankToday: out.rankToday, playersToday: out.playersToday, beatShare: out.beatShare, isTopToday: out.rankToday === 1 };
    },
  }, performance.now());

  const staffPanel = createStaffPanel({
    board, channel, sound, storage,
    health: () => ({
      fps: fps.average(), uptimeMs: performance.now() - openedAt,
      runsStarted: session.runsStarted, runsSaved,
    }),
    onOpenChange(open, at) {
      if (open) { pausedAt = at; sound.trackOff(); }
      else if (pausedAt !== null) { pausedFor += at - pausedAt; pausedAt = null; }
    },
  });

  let combo = 0;
  let lastCountdown: number | null = null;

  function moodFor(now: number): Mood {
    switch (session.phase) {
      case 'attract': {
        const slide = attractSlideAt(now - session.phaseAt);
        return slide === 'flick' ? 'day' : slide === 'track' ? 'dusk' : slide === 'react' ? 'night' : 'dawn';
      }
      case 'results': case 'saved': return 'glow';
      default: return session.kind === 'flick' ? 'day' : session.kind === 'track' ? 'dusk' : 'night';
    }
  }

  function handle(e: SessionEvent) {
    switch (e.type) {
      case 'phase':
        if (e.phase === 'attract') { fx.clear(); sound.trackOff(); }
        if (e.phase === 'results') { sound.trackOff(); sound.fanfare(); }
        if (e.phase === 'saved') { fx.burst(W / 2, 470, 60, C.gold, 900); sound.fanfare(); }
        broadcast(true);
        break;
      case 'roundStart': combo = 0; sound.tick(true); broadcast(true); break;
      case 'roundEnd': sound.trackOff(); break;
      case 'abandoned': fx.clear(); sound.trackOff(); break;
      case 'saved': break;
      case 'round': {
        const r = e.event;
        if (r.type === 'hit') {
          combo++;
          fx.burst(r.x, r.y, 22, '#BFEFFF');
          fx.ring(r.x, r.y, 40, '#FFFFFF');
          fx.label(r.x, r.y - 30, `+${r.points}`, r.points >= 60 ? C.gold : C.white, 42);
          sound.hit(combo);
        } else if (r.type === 'miss') {
          combo = 0;
          fx.burst(r.x, r.y, 8, 'rgba(255,255,255,0.6)', 220);
          fx.label(r.x, r.y - 20, `${r.points}`, C.coral, 32, 600);
          sound.miss();
        } else if (r.type === 'expire') {
          combo = 0;
          fx.ring(r.x, r.y, 30, 'rgba(255,255,255,0.4)');
          sound.expire();
        } else if (r.type === 'lock') sound.trackOn();
        else if (r.type === 'unlock') sound.trackOff();
        else if (r.type === 'flash') sound.flash();
        else if (r.type === 'react') { sound.react(r.ms < 250); fx.burst(W / 2 - 420, 500, 26, C.gold, 700); fx.burst(W / 2 + 420, 500, 26, C.gold, 700); }
        else if (r.type === 'early') sound.early();
        else if (r.type === 'slow') sound.miss();
        break;
      }
    }
  }

  let lastBroadcast = 0;
  function broadcast(force = false) {
    const now = performance.now();
    if (!force && now - lastBroadcast < 500) return;
    lastBroadcast = now;
    channel.send({ type: 'status', status: { phase: session.phase, round: session.kind, roundIndex: session.roundIndex, score: session.score, at: Date.now() } });
  }

  // ------------------------------------------------------------------ input

  window.addEventListener('pointermove', (e) => {
    if (staffPanel.isOpen()) return;
    const [x, y] = toLogical(e.clientX, e.clientY);
    pointer.x = x; pointer.y = y; pointer.seen = true;
    hits.hover = hits.at(x, y);
    session.pointerMove(x, y, gameTime(e.timeStamp));
  });

  window.addEventListener('pointerdown', (e) => {
    if (staffPanel.isOpen()) return;
    sound.unlock();
    const [x, y] = toLogical(e.clientX, e.clientY);
    pointer.x = x; pointer.y = y; pointer.seen = true;
    if (session.phase === 'results') {
      const id = hits.at(x, y);
      session.pointerMove(x, y, gameTime(e.timeStamp));
      if (!id) return;
      sound.click();
      if (id === 'save') session.submit(gameTime(e.timeStamp));
      else if (id.startsWith('up')) session.cycleLetter(Number(id.slice(2)), -1, gameTime(e.timeStamp));
      else if (id.startsWith('dn')) session.cycleLetter(Number(id.slice(2)), 1, gameTime(e.timeStamp));
      else if (id.startsWith('slot')) session.slot = Number(id.slice(4));
      return;
    }
    session.pointerDown(x, y, gameTime(e.timeStamp));
  });

  window.addEventListener('keydown', (e) => {
    if (staffPanel.isOpen()) return;
    sound.unlock();
    const now = gameTime(e.timeStamp);
    if (session.phase === 'attract' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); session.start(now); return; }
    if (session.phase === 'saved' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); session.pointerDown(pointer.x, pointer.y, now); return; }
    if (session.phase !== 'results') return;
    if (e.key === 'Enter') session.submit(now);
    else if (e.key === 'Backspace') session.backspace(now);
    else if (e.key === 'ArrowLeft') session.slot = Math.max(0, session.slot - 1);
    else if (e.key === 'ArrowRight') session.slot = Math.min(2, session.slot + 1);
    else if (e.key === 'ArrowUp') session.cycleLetter(session.slot, -1, now);
    else if (e.key === 'ArrowDown') session.cycleLetter(session.slot, 1, now);
    else if (e.key.length === 1) session.typeLetter(e.key, now);
  });

  // ------------------------------------------------------------------ loop

  let last = gameTime(performance.now());
  function frame(now: number) {
    const frameStartedAt = SOAK_MODE ? performance.now() : 0;
    fps.frame(now);
    const gameNow = gameTime(now);
    const dt = Math.min(50, Math.max(0, gameNow - last));
    last = gameNow;
    session.update(gameNow);
    for (const e of session.events) handle(e);
    session.events.length = 0;

    const cd = countdownValue(session, gameNow);
    if (cd !== lastCountdown) { if (cd !== null) sound.tick(false); lastCountdown = cd; }
    if (session.round instanceof TrackRound && session.round.locked) sound.trackPitch(session.round.share());

    sky.setMood(moodFor(gameNow));
    let flash = 0;
    if (session.phase === 'play' && session.round instanceof ReactRound && session.round.phase === 'flash') {
      flash = Math.max(0.18, 0.95 - session.round.flashAge(gameNow) / 400);
    }

    beginFrame();
    sky.draw(ctx, gameNow, dt, flash);
    hits.clear();
    const f: Frame = { ctx, now: gameNow, dt, session, hits, board, pointer };
    switch (session.phase) {
      case 'attract': drawAttract(f); break;
      case 'intro': drawIntro(f); break;
      case 'play': drawPlay(f); break;
      case 'results': drawResults(f); break;
      case 'saved': drawSaved(f); break;
    }
    fx.draw(ctx, dt);
    ctx.restore();

    canvas.style.cursor = session.phase === 'play' ? 'none' : hits.hover ? 'pointer' : 'default';
    broadcast();
    if (SOAK_MODE) {
      frameWorkTimes![frameWorkCount % SOAK_FRAME_BUFFER_SIZE] = performance.now() - frameStartedAt;
      frameWorkCount++;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Test hook for automated play-throughs in development and soak builds; production strips it.
  if (import.meta.env.DEV || SOAK_MODE) {
    (window as unknown as { skyshot: unknown }).skyshot = {
      session,
      board,
      timeScale,
      toClient: (x: number, y: number) => [offX + x * scale, offY + y * scale],
      state: () => {
        const round = session.round;
        const roundState = round instanceof FlickRound
          ? { kind: round.kind, target: round.target ? { x: round.target.x, y: round.target.y, r: round.target.r } : null }
          : round instanceof TrackRound
            ? { kind: round.kind, x: round.x, y: round.y, r: round.r }
            : round instanceof ReactRound
              ? { kind: round.kind, phase: round.phase, trial: round.trial }
              : null;
        return {
          phase: session.phase,
          round: roundState,
          roundIndex: session.roundIndex,
          score: session.score,
          initials: session.initials.join(''),
          runsStarted: session.runsStarted,
          runsFinished: session.runsFinished,
          runsSaved,
          savedScores: board.all().length,
          scoreStorageBytes: (storage.getItem(STORAGE_KEY)?.length ?? 0) * 2,
          effects: {
            active: fx.active(),
            sparks: fx.sparks.length,
            labels: fx.labels.length,
            rings: fx.rings.length,
          },
          queuedEvents: session.events.length,
        };
      },
      frameTimesSince: (cursor: number) => {
        const start = Math.max(cursor, frameWorkCount - SOAK_FRAME_BUFFER_SIZE);
        const count = frameWorkCount - start;
        const times = Array.from({ length: count }, (_, i) => frameWorkTimes![((start + i) % SOAK_FRAME_BUFFER_SIZE)]);
        return { nextCursor: frameWorkCount, dropped: Math.max(0, start - cursor), times };
      },
    };
  }
}

if (new URLSearchParams(window.location.search).get('view') === 'board') runBoardView();
else runGame();
