import { FLICK, H, TIMING, TIERS, TRACK, W } from '../config';
import { ATTRACT_TIMING, attractElapsedAt, attractSlideAt, reactDemoPhaseAt, type AttractSlide } from '../core/attract';
import { clamp, easeOutCubic, makeRng } from '../core/math';
import { FlickRound, ReactRound, TrackRound } from '../core/rounds';
import { reactPoints, tierFor } from '../core/scoring';
import { coachTip } from '../core/coach';
import { ROUND_ORDER, type Session } from '../core/session';
import type { BoardSource } from '../booth/board-source';
import { C, button, fmt, panel, roundRect, text, wrapText, type Hits } from './ui';

export interface Frame {
  ctx: CanvasRenderingContext2D;
  now: number;
  dt: number;
  session: Session;
  hits: Hits;
  board: BoardSource;
  pointer: { x: number; y: number; seen: boolean };
}

const ROUND_INFO = {
  flick: { title: 'Flick', line: 'Click each orb as fast as you can. Every one appears somewhere new.', skill: 'Snap aim' },
  track: { title: 'Track', line: 'Keep your cursor on the glider. It speeds up.', skill: 'Tracking' },
  react: { title: 'React', line: 'Wait for the lightning, then click. Too early costs points.', skill: 'Reaction' },
} as const;

// ------------------------------------------------------------------ shared pieces

function orb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 1, lifeLeft = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.9);
  glow.addColorStop(0, 'rgba(120,215,255,0.55)');
  glow.addColorStop(1, 'rgba(120,215,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  body.addColorStop(0, '#E9FAFF');
  body.addColorStop(0.45, '#5CCBFF');
  body.addColorStop(1, '#0A6FD6');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(x, y, Math.max(4, r * 0.14), 0, Math.PI * 2); ctx.fill();
  if (lifeLeft < 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeLeft); ctx.stroke();
  }
  ctx.restore();
}

function crosshair(ctx: CanvasRenderingContext2D, x: number, y: number, color = '#FFFFFF') {
  ctx.save();
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? color : 'rgba(0,20,60,0.55)';
    ctx.lineWidth = pass ? 2.5 : 6;
    ctx.beginPath();
    ctx.moveTo(x - 22, y); ctx.lineTo(x - 8, y);
    ctx.moveTo(x + 8, y); ctx.lineTo(x + 22, y);
    ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 8);
    ctx.moveTo(x, y + 8); ctx.lineTo(x, y + 22);
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function glider(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, heading: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,20,60,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, -size * 0.75);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.7, size * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function hud(f: Frame, score = f.session.score, roundIndex = f.session.roundIndex) {
  const { ctx, session } = f;
  const g = ctx.createLinearGradient(0, 0, 0, 120);
  g.addColorStop(0, 'rgba(3,10,30,0.55)');
  g.addColorStop(1, 'rgba(3,10,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 130);
  text(ctx, 'SKY SHOT', 64, 74, 34, { weight: 800, spacing: 3 });
  // Round pills.
  const pw = 210, gap = 18, x0 = W / 2 - (pw * 3 + gap * 2) / 2;
  ROUND_ORDER.forEach((k, i) => {
    const x = x0 + i * (pw + gap), cur = i === roundIndex, done = i < roundIndex;
    ctx.save();
    roundRect(ctx, x, 40, pw, 50, 25);
    ctx.fillStyle = cur ? C.white : done ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.restore();
    text(ctx, `${i + 1}  ${ROUND_INFO[k].title}`, x + pw / 2, 66, 24, { align: 'center', baseline: 'middle', color: cur ? C.ink : C.white, weight: 700 });
  });
  text(ctx, 'SCORE', W - 64, 30, 17, { align: 'right', color: C.dim, weight: 700, spacing: 2, baseline: 'top' });
  text(ctx, fmt(score), W - 64, 96, 44, { align: 'right', weight: 800 });

  const r = session.round;
  if (session.phase === 'play' && r && r.durationMs) {
    const left = clamp(1 - (f.now - r.startedAt) / r.durationMs, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, 118, W, 8);
    ctx.fillStyle = left < 0.2 ? C.coral : C.white;
    ctx.fillRect(0, 118, W * left, 8);
    text(ctx, `${Math.ceil((r.durationMs * left) / 1000)}s`, W / 2, 160, 30, { align: 'center', color: left < 0.2 ? C.coral : C.dim, weight: 700 });
  }
}

// ------------------------------------------------------------------ attract

const demo = (() => {
  const rng = makeRng(3);
  return Array.from({ length: 7 }, () => ({ x: rng.range(120, W - 120), y: rng.range(220, H - 160), r: rng.range(24, 46), ph: rng.range(0, 6), sp: rng.range(0.3, 0.7) }));
})();

const FLICK_DEMO_TARGETS: readonly [number, number][] = [[340, 430], [960, 660], [1580, 430]];
const FLICK_DEMO_HIT_AT = 0.72;
const FLICK_DEMO_POINTS = 31;
/** The demo score carries across the three demo slides, like a real run. */
const FLICK_DEMO_TOTAL = FLICK_DEMO_TARGETS.length * FLICK_DEMO_POINTS;
const TRACK_DEMO_SHARE = 0.9;
const REACT_DEMO_MS = 226;

function previousAttractSlide(slide: AttractSlide): AttractSlide {
  switch (slide) {
    case 'title': return 'challenge';
    case 'flick': return 'title';
    case 'track': return 'flick';
    case 'react': return 'track';
    case 'challenge': return 'react';
  }
}

function attractSlideDuration(slide: AttractSlide): number {
  return slide === 'title' ? ATTRACT_TIMING.titleMs
    : slide === 'challenge' ? ATTRACT_TIMING.challengeMs
      : ATTRACT_TIMING.beatMs;
}

function drawAttractSlide(f: Frame, slide: AttractSlide, elapsedMs: number, top: ReturnType<BoardSource['today']>) {
  if (slide === 'title') drawAttractTitle(f, top);
  else if (slide === 'challenge') drawTodayChallenge(f.ctx, top);
  else drawHowItPlays(f, slide, elapsedMs);
}

export function drawAttract(f: Frame) {
  const { ctx, now, board, hits, session } = f;
  const elapsed = Math.max(0, now - session.phaseAt);
  const slide = attractSlideAt(elapsed);
  const slideElapsed = attractElapsedAt(elapsed);
  const top = board.today(5);

  if (elapsed >= ATTRACT_TIMING.fadeMs && slideElapsed < ATTRACT_TIMING.fadeMs) {
    const fade = slideElapsed / ATTRACT_TIMING.fadeMs;
    const previous = previousAttractSlide(slide);
    const previousElapsed = attractSlideDuration(previous) - ATTRACT_TIMING.fadeMs + slideElapsed;
    ctx.save();
    ctx.globalAlpha = 1 - fade;
    drawAttractSlide(f, previous, previousElapsed, top);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = fade;
    drawAttractSlide(f, slide, slideElapsed, top);
    ctx.restore();
  } else {
    drawAttractSlide(f, slide, slideElapsed, top);
  }

  ctx.save();
  roundRect(ctx, 120, 762, 560, 132, 34);
  ctx.fillStyle = 'rgba(3,10,30,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  ctx.save();
  ctx.globalAlpha = 0.85 + 0.15 * pulse;
  button(ctx, hits, 'start', 'Click anywhere to play', 140, 780, 520, 96, { primary: true, px: 36 });
  ctx.restore();
  const footer = ctx.createLinearGradient(0, H - 132, 0, H);
  footer.addColorStop(0, 'rgba(3,10,30,0)');
  footer.addColorStop(0.45, 'rgba(3,10,30,0.78)');
  footer.addColorStop(1, 'rgba(3,10,30,0.9)');
  ctx.fillStyle = footer;
  ctx.fillRect(0, H - 132, W, 132);
  text(ctx, 'Made for a Cloud9 booth  ·  built with JetBrains WebStorm and Junie', W / 2, H - 40, 22, { align: 'center', color: C.white, weight: 600, shadow: true });
}

function drawAttractTitle(f: Frame, top: ReturnType<BoardSource['today']>) {
  const { ctx, now, board } = f;
  for (const d of demo) orb(ctx, d.x + Math.sin(now / 1000 * d.sp + d.ph) * 40, d.y + Math.cos(now / 1300 * d.sp + d.ph) * 26, d.r, 0.28);

  text(ctx, 'BOOTH CHALLENGE  ·  90 SECONDS', 140, 248, 26, { color: C.sky, weight: 800, spacing: 4 });
  ctx.save();
  const tg = ctx.createLinearGradient(140, 280, 140, 460);
  tg.addColorStop(0, '#FFFFFF');
  tg.addColorStop(1, '#9EDCFF');
  ctx.font = `900 210px ${'"SF Pro Display", "Segoe UI", system-ui, sans-serif'}`;
  ctx.fillStyle = tg;
  ctx.shadowColor = 'rgba(0,30,90,0.45)';
  ctx.shadowBlur = 40;
  ctx.fillText('SKY SHOT', 130, 450);
  ctx.restore();
  text(ctx, 'Three gamer skills. One sky rank.', 140, 530, 52, { weight: 600 });

  const skills: [string, string][] = [['Flick', 'Snap to targets'], ['Track', 'Stay on the glider'], ['React', 'Beat the lightning']];
  skills.forEach(([t, s], i) => {
    const x = 140 + i * 300;
    panel(ctx, x, 590, 280, 132, 24, 'rgba(6,18,42,0.42)');
    text(ctx, `${i + 1}`, x + 30, 640, 30, { color: C.sky, weight: 800 });
    text(ctx, t, x + 66, 640, 32, { weight: 800 });
    text(ctx, s, x + 30, 690, 24, { color: C.dim, weight: 600 });
  });

  // Today's top five.
  panel(ctx, 1210, 200, 580, 700, 32);
  text(ctx, "TODAY'S TOP 5", 1260, 268, 26, { color: C.sky, weight: 800, spacing: 3 });
  if (top.length === 0) text(ctx, 'No scores yet. Be the first!', 1260, 340, 30, { color: C.dim, weight: 600 });
  top.forEach((e, i) => {
    const y = 330 + i * 104;
    text(ctx, `${i + 1}`, 1262, y + 40, 44, { weight: 900, color: i === 0 ? C.gold : C.white });
    text(ctx, e.initials, 1330, y + 40, 44, { weight: 800, spacing: 4 });
    text(ctx, fmt(e.score), 1740, y + 40, 44, { weight: 800, align: 'right' });
    text(ctx, e.tier, 1330, y + 76, 22, { color: C.dim, weight: 600 });
  });
  text(ctx, `${board.playersToday()} players today`, 1260, 868, 24, { color: C.dim, weight: 600 });
}

function drawHowItPlays(f: Frame, slide: 'flick' | 'track' | 'react', beatElapsed: number) {
  const { ctx } = f;
  let score = 0;
  if (slide === 'flick') {
    const segmentMs = ATTRACT_TIMING.beatMs / FLICK_DEMO_TARGETS.length;
    const targetIndex = Math.min(FLICK_DEMO_TARGETS.length - 1, Math.floor(beatElapsed / segmentMs));
    const segmentProgress = Math.min(1, (beatElapsed - targetIndex * segmentMs) / segmentMs);
    const targetX = FLICK_DEMO_TARGETS[targetIndex][0], targetY = FLICK_DEMO_TARGETS[targetIndex][1];
    const fromX = targetIndex === 0 ? 960 : FLICK_DEMO_TARGETS[targetIndex - 1][0];
    const fromY = targetIndex === 0 ? 700 : FLICK_DEMO_TARGETS[targetIndex - 1][1];
    const snap = clamp(segmentProgress / 0.18, 0, 1);
    const ghostX = fromX + (targetX - fromX) * snap;
    const ghostY = fromY + (targetY - fromY) * snap;
    const pop = easeOutCubic(segmentProgress / 0.12);
    orb(ctx, targetX, targetY, FLICK.radiusStart * (0.65 + 0.35 * pop));

    if (segmentProgress >= FLICK_DEMO_HIT_AT) {
      const age = (segmentProgress - FLICK_DEMO_HIT_AT) / (1 - FLICK_DEMO_HIT_AT);
      ctx.save();
      ctx.globalAlpha = 1 - age;
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(targetX, targetY, FLICK.radiusStart + 10 + age * 54, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        ctx.moveTo(targetX + Math.cos(angle) * 22, targetY + Math.sin(angle) * 22);
        ctx.lineTo(targetX + Math.cos(angle) * (FLICK.radiusStart + 18 + age * 24), targetY + Math.sin(angle) * (FLICK.radiusStart + 18 + age * 24));
      }
      ctx.stroke();
      ctx.restore();
      text(ctx, '+31', targetX, targetY - FLICK.radiusStart - 24 - age * 58, 36, { align: 'center', weight: 900, color: C.gold, shadow: true });
    }
    crosshair(ctx, ghostX, ghostY, C.gold);
    score = Math.min(FLICK_DEMO_TARGETS.length, targetIndex + (segmentProgress >= FLICK_DEMO_HIT_AT ? 1 : 0)) * FLICK_DEMO_POINTS;
  } else if (slide === 'track') {
    const phase = beatElapsed / ATTRACT_TIMING.beatMs * Math.PI * 2;
    const x = W / 2 + Math.sin(phase) * 460;
    const y = 500 + Math.sin(phase * 2) * 140;
    const heading = Math.atan2(Math.cos(phase * 2) * 280, Math.cos(phase) * 460);
    const share = Math.min(TRACK_DEMO_SHARE, beatElapsed / ATTRACT_TIMING.beatMs * TRACK_DEMO_SHARE);
    ctx.save();
    ctx.lineWidth = 9;
    ctx.strokeStyle = C.gold;
    ctx.beginPath(); ctx.arc(x, y, TRACK.radiusStart, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,209,102,0.16)';
    ctx.fill();
    ctx.restore();
    glider(ctx, x, y, TRACK.radiusStart * 0.62, heading, C.gold);
    crosshair(ctx, x, y, C.gold);
    text(ctx, `${Math.round(share * 100)}%`, W / 2, 360, 104, { align: 'center', weight: 900, color: C.gold, shadow: true });
    text(ctx, 'ON TARGET', W / 2, 416, 28, { align: 'center', color: C.white, weight: 800, spacing: 3, shadow: true });
    score = FLICK_DEMO_TOTAL + Math.round(TRACK.maxPoints * share);
  } else {
    const phase = reactDemoPhaseAt(beatElapsed);
    if (phase === 'flash') {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#EAF6FF';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = C.white;
      ctx.shadowColor = C.sky;
      ctx.shadowBlur = 32;
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      const pts = bolt(13);
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i) ctx.lineTo(pts[i][0], pts[i][1]);
        else ctx.moveTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
      ctx.restore();
      text(ctx, 'CLICK!', W / 2, 590, 120, { align: 'center', weight: 900, color: C.ink, shadow: true });
    } else if (phase === 'result') {
      text(ctx, `${REACT_DEMO_MS} ms`, W / 2, 560, 140, { align: 'center', weight: 900, color: C.gold, shadow: true });
      text(ctx, grade(REACT_DEMO_MS), W / 2, 640, 44, { align: 'center', weight: 700, color: C.white, shadow: true });
    } else {
      text(ctx, 'Wait for it…', W / 2, 580, 64, { align: 'center', color: C.white, weight: 800, shadow: true });
    }
  }

  if (slide === 'react') {
    score = FLICK_DEMO_TOTAL + Math.round(TRACK.maxPoints * TRACK_DEMO_SHARE) + (reactDemoPhaseAt(beatElapsed) === 'result' ? reactPoints(REACT_DEMO_MS) : 0);
  }
  hud(f, score, slide === 'flick' ? 0 : slide === 'track' ? 1 : 2);
  drawDemoHeading(ctx, slide);
}

function drawDemoHeading(ctx: CanvasRenderingContext2D, slide: 'flick' | 'track' | 'react') {
  const info = ROUND_INFO[slide];
  const shade = ctx.createLinearGradient(0, 128, 0, 286);
  shade.addColorStop(0, 'rgba(3,10,30,0.82)');
  shade.addColorStop(1, 'rgba(3,10,30,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 128, W, 158);

  ctx.save();
  roundRect(ctx, 64, 144, 136, 48, 24);
  ctx.fillStyle = 'rgba(3,10,30,0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  text(ctx, 'DEMO', 132, 168, 20, { align: 'center', baseline: 'middle', weight: 900, color: C.white, spacing: 2 });
  text(ctx, info.title.toUpperCase(), W / 2, 184, 50, { align: 'center', weight: 900, color: C.gold, shadow: true, spacing: 3 });
  text(ctx, info.line, W / 2, 230, 27, { align: 'center', weight: 700, color: C.white, shadow: true });
}

function drawTodayChallenge(ctx: CanvasRenderingContext2D, top: ReturnType<BoardSource['today']>) {
  panel(ctx, 180, 200, 1560, 540, 32);
  text(ctx, "TODAY'S CHALLENGE", W / 2, 275, 28, { align: 'center', color: C.sky, weight: 800, spacing: 4 });
  if (top.length) {
    text(ctx, "TODAY'S BEST", W / 2, 345, 24, { align: 'center', color: C.dim, weight: 700, spacing: 3 });
    text(ctx, `${top[0].initials}  ·  ${fmt(top[0].score)}`, W / 2, 435, 68, { align: 'center', weight: 900, shadow: true });
    text(ctx, 'Can you beat it?', W / 2, 500, 36, { align: 'center', color: C.gold, weight: 700 });
  } else {
    text(ctx, "Be the first in today's sky", W / 2, 430, 58, { align: 'center', weight: 900, shadow: true });
  }

  text(ctx, "TODAY'S TOP 3", W / 2, 565, 22, { align: 'center', color: C.sky, weight: 800, spacing: 3 });
  for (let i = 0; i < 3; i++) {
    const x = 270 + i * 480;
    panel(ctx, x, 590, 420, 100, 20, 'rgba(6,18,42,0.42)');
    if (top[i]) {
      text(ctx, `${i + 1}`, x + 32, 650, 34, { color: i === 0 ? C.gold : C.white, weight: 900 });
      text(ctx, top[i].initials, x + 92, 650, 34, { weight: 800, spacing: 3 });
      text(ctx, fmt(top[i].score), x + 388, 650, 34, { align: 'right', weight: 800 });
    } else {
      text(ctx, 'No score yet', x + 210, 650, 26, { align: 'center', color: C.dim, weight: 600 });
    }
  }
}

// ------------------------------------------------------------------ intro + countdown

export function countdownValue(session: Session, now: number): number | null {
  if (session.phase !== 'intro') return null;
  const t = now - session.phaseAt, start = TIMING.introMs - 1800;
  if (t < start) return null;
  return 3 - Math.min(2, Math.floor((t - start) / 600));
}

export function drawIntro(f: Frame) {
  const { ctx, now, session } = f;
  hud(f);
  const info = ROUND_INFO[session.kind];
  const t = now - session.phaseAt;
  const a = easeOutCubic(t / 400);
  ctx.save();
  ctx.globalAlpha = a;
  text(ctx, `ROUND ${session.roundIndex + 1} OF 3  ·  ${info.skill.toUpperCase()}`, W / 2, 330, 30, { align: 'center', color: C.sky, weight: 800, spacing: 4 });
  text(ctx, info.title, W / 2, 520, 200, { align: 'center', weight: 900, shadow: true });
  text(ctx, info.line, W / 2, 610, 40, { align: 'center', weight: 600, color: C.dim });
  ctx.restore();
  const n = countdownValue(session, now);
  if (n !== null) {
    const local = ((t - (TIMING.introMs - 1800)) % 600) / 600;
    const s = 1.4 - 0.4 * easeOutCubic(local);
    ctx.save();
    ctx.translate(W / 2, 820);
    ctx.scale(s, s);
    ctx.globalAlpha = 1 - local * 0.6;
    text(ctx, `${n}`, 0, 0, 150, { align: 'center', baseline: 'middle', weight: 900, color: C.gold });
    ctx.restore();
  }
}

// ------------------------------------------------------------------ play

export function drawPlay(f: Frame) {
  const { ctx, now, session, pointer } = f;
  const r = session.round;
  if (r instanceof FlickRound && r.target) {
    const t = r.target, age = now - t.spawnedAt;
    const pop = easeOutCubic(age / 140);
    orb(ctx, t.x, t.y, t.r * (0.6 + 0.4 * pop), 1, clamp(1 - age / 1700, 0, 1));
  } else if (r instanceof TrackRound) {
    const on = r.locked;
    ctx.save();
    ctx.lineWidth = on ? 9 : 5;
    ctx.strokeStyle = on ? C.gold : 'rgba(255,255,255,0.8)';
    ctx.setLineDash(on ? [] : [14, 12]);
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    if (on) { ctx.fillStyle = 'rgba(255,209,102,0.16)'; ctx.fill(); }
    ctx.restore();
    glider(ctx, r.x, r.y, r.r * 0.62, r.heading, on ? C.gold : C.white);
    text(ctx, `${Math.round(r.share() * 100)}%`, W / 2, 250, 64, { align: 'center', weight: 900, color: on ? C.gold : C.white, shadow: true });
    text(ctx, 'ON TARGET', W / 2, 290, 22, { align: 'center', color: C.dim, weight: 800, spacing: 3 });
  } else if (r instanceof ReactRound) {
    drawReact(f, r);
  }
  hud(f);
  if (pointer.seen && !(r instanceof ReactRound)) crosshair(ctx, pointer.x, pointer.y, r instanceof TrackRound && r.locked ? C.gold : C.white);
}

const bolts = new Map<number, [number, number][]>();
function bolt(seed: number): [number, number][] {
  let b = bolts.get(seed);
  if (!b) {
    const rng = makeRng(seed);
    b = [];
    let x = W / 2 + rng.range(-300, 300), y = 0;
    while (y < H * 0.82) { b.push([x, y]); x += rng.range(-90, 90); y += rng.range(50, 110); }
    bolts.set(seed, b);
    if (bolts.size > 12) bolts.delete(bolts.keys().next().value!);
  }
  return b;
}

function grade(ms: number) {
  return ms < 200 ? 'Lightning fast' : ms < 250 ? 'Pro reflexes' : ms < 320 ? 'Quick' : ms < 420 ? 'Solid' : 'Keep practising';
}

function drawReact(f: Frame, r: ReactRound) {
  const { ctx, now } = f;
  // Trial dots.
  for (let i = 0; i < TIMING.reactTrials; i++) {
    const x = W / 2 - (TIMING.reactTrials - 1) * 30 + i * 60;
    ctx.beginPath(); ctx.arc(x, 210, 12, 0, Math.PI * 2);
    ctx.fillStyle = i < r.trial ? (r.times[i] === null ? C.coral : C.gold) : i === r.trial ? C.white : 'rgba(255,255,255,0.25)';
    ctx.fill();
  }
  if (r.phase === 'wait') {
    const p = 0.55 + 0.45 * Math.sin(now / 260);
    if (r.lastWasEarly && r.phaseAge(now) < 900) {
      text(ctx, 'Too soon!', W / 2, 520, 120, { align: 'center', weight: 900, color: C.coral, shadow: true });
      text(ctx, 'Wait for the lightning.', W / 2, 600, 40, { align: 'center', weight: 600, color: C.dim });
    } else {
      text(ctx, 'Wait for the lightning…', W / 2, 560, 76, { align: 'center', weight: 800, alpha: p });
    }
  } else if (r.phase === 'flash') {
    const age = r.flashAge(now);
    const pts = bolt(r.trial * 7919 + 13);
    ctx.save();
    ctx.globalAlpha = clamp(1 - age / 500, 0.35, 1);
    ctx.strokeStyle = '#FFFFFF';
    ctx.shadowColor = '#9EDCFF';
    ctx.shadowBlur = 40;
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
    text(ctx, 'CLICK!', W / 2, 560, 170, { align: 'center', weight: 900, color: C.ink });
  } else if (r.phase === 'show') {
    const ms = r.lastMs;
    if (ms === null) {
      text(ctx, r.lastWasEarly ? 'Skipped' : 'Too slow', W / 2, 540, 110, { align: 'center', weight: 900, color: C.coral, shadow: true });
    } else {
      text(ctx, `${ms} ms`, W / 2, 560, 170, { align: 'center', weight: 900, color: C.gold, shadow: true });
      text(ctx, grade(ms), W / 2, 640, 44, { align: 'center', weight: 700, color: C.white });
    }
  }
}

// ------------------------------------------------------------------ results + initials

export function drawResults(f: Frame) {
  const { ctx, now, session, hits, board } = f;
  const res = session.result!;
  const tier = tierFor(res.total);
  const t = now - session.phaseAt;
  const a = easeOutCubic(t / 500);
  ctx.save();
  ctx.globalAlpha = a;

  // Skill card.
  panel(ctx, 120, 150, 940, 800, 36);
  text(ctx, 'YOUR SKY RANK', 180, 230, 26, { color: C.sky, weight: 800, spacing: 4 });
  text(ctx, tier.name, 176, 340, 104, { weight: 900, shadow: true });
  // Tier ladder.
  TIERS.forEach((tr, i) => {
    const x = 180 + i * 170;
    ctx.fillStyle = i <= tier.index ? C.gold : 'rgba(255,255,255,0.2)';
    roundRect(ctx, x, 378, 156, 10, 5); ctx.fill();
    text(ctx, tr.name, x, 418, 17, { color: i === tier.index ? C.gold : C.dim, weight: 700 });
  });
  const counted = clamp(t / 900, 0, 1);
  text(ctx, fmt(res.total * easeOutCubic(counted)), 176, 540, 120, { weight: 900, color: C.white });
  text(ctx, tier.next ? `${fmt(tier.next.min - res.total)} points to ${tier.next.name}` : 'Top rank. Legendary.', 180, 590, 28, { color: C.dim, weight: 600 });

  const rows: [string, string, string][] = [
    ['Flick', `${res.flick.hits} hits  ·  ${Math.round(res.flick.accuracy * 100)}% accuracy`, res.flick.avgHitMs ? `${res.flick.avgHitMs} ms avg` : '—'],
    ['Track', `${Math.round(res.track.onTargetShare * 100)}% on target`, `${(res.track.longestLockMs / 1000).toFixed(1)} s longest lock`],
    ['React', res.react.bestMs !== null ? `${res.react.bestMs} ms best` : 'No clean reaction', res.react.medianMs !== null ? `${res.react.medianMs} ms median` : '—'],
  ];
  const coach = coachTip(res);
  rows.forEach(([k, v, s], i) => {
    const y = 630 + i * 84;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(ctx, 170, y, 840, 72, 18); ctx.fill();
    const best = ROUND_ORDER[i] === coach.strongest;
    text(ctx, k, 200, y + 46, 30, { weight: 800, color: best ? C.gold : C.sky });
    text(ctx, v, 340, y + 46, 30, { weight: 700 });
    text(ctx, s, 985, y + 46, 24, { weight: 600, color: C.dim, align: 'right' });
  });
  wrapText(ctx, coach.tip, 180, 896, 840, 24, 32, { weight: 600, color: C.white, alpha: 0.85 });

  // Initials.
  const pv = board.preview(res.total);
  panel(ctx, 1120, 150, 680, 800, 36);
  text(ctx, pv.of === 0 ? 'FIRST SCORE TODAY' : `#${pv.rank} TODAY`, 1460, 240, 40, { align: 'center', weight: 900, color: C.gold });
  text(ctx, pv.of === 0 ? 'Claim the top spot.' : `You beat ${Math.round(pv.beatShare * 100)}% of today's players.`, 1460, 290, 28, { align: 'center', weight: 600, color: C.dim });
  text(ctx, 'Enter your initials', 1460, 390, 36, { align: 'center', weight: 800 });
  for (let i = 0; i < 3; i++) {
    const x = 1220 + i * 170, active = i === session.slot;
    button(ctx, hits, `up${i}`, '▲', x + 20, 430, 110, 64, { px: 30 });
    ctx.save();
    roundRect(ctx, x, 510, 150, 170, 26);
    ctx.fillStyle = active ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)';
    ctx.fill();
    if (active) { ctx.strokeStyle = C.sky; ctx.lineWidth = 4; ctx.stroke(); }
    ctx.restore();
    hits.add(`slot${i}`, x, 510, 150, 170);
    text(ctx, session.initials[i], x + 75, 598, 110, { align: 'center', baseline: 'middle', weight: 900 });
    button(ctx, hits, `dn${i}`, '▼', x + 20, 696, 110, 64, { px: 30 });
  }
  button(ctx, hits, 'save', 'Save my score', 1220, 800, 480, 92, { primary: true, px: 34 });
  text(ctx, 'Or type letters, then press Enter', 1460, 926, 22, { align: 'center', color: C.dim, weight: 600 });
  ctx.restore();

  const idleLeft = TIMING.resultsIdleMs - (now - session.lastInputAt);
  if (idleLeft < 10_000) text(ctx, `Back to start in ${Math.ceil(idleLeft / 1000)} s`, W / 2, H - 50, 26, { align: 'center', color: C.dim, weight: 700 });
}

export function drawSaved(f: Frame) {
  const { ctx, now, session } = f;
  const o = session.saveOutcome!;
  const t = now - session.phaseAt;
  const s = 0.8 + 0.2 * easeOutCubic(t / 500);
  ctx.save();
  ctx.translate(W / 2, 470);
  ctx.scale(s, s);
  text(ctx, o.isTopToday ? 'NEW #1 TODAY!' : 'SCORE SAVED', 0, -170, 40, { align: 'center', weight: 900, color: C.sky, spacing: 4 });
  text(ctx, `#${o.rankToday}`, 0, 60, 300, { align: 'center', weight: 900, color: o.isTopToday ? C.gold : C.white, shadow: true });
  ctx.restore();
  text(ctx, `${session.savedInitials}  ·  ${fmt(session.result!.total)} points  ·  ${session.result!.tier}`, W / 2, 680, 48, { align: 'center', weight: 800 });
  text(ctx, `out of ${o.playersToday} players today. Check the big screen!`, W / 2, 750, 34, { align: 'center', weight: 600, color: C.dim });
  text(ctx, 'Next player: click to start', W / 2, 900, 36, { align: 'center', weight: 800, alpha: 0.6 + 0.4 * Math.sin(now / 300) });
}
