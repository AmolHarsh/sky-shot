import { H, W } from '../config';
import type { BoardView } from '../booth/board-view';
import { Sky } from './sky';
import { C, fmt, panel, roundRect, text } from './ui';

const MEDALS = ['#FFD166', '#DDEBFF', '#D99862'];

/** Draw the public leaderboard on the shared, letterboxed 1920×1080 canvas. */
export function drawBoard(ctx: CanvasRenderingContext2D, sky: Sky, view: BoardView, now: number, dt: number) {
  sky.setMood('night');
  sky.draw(ctx, now, dt);

  text(ctx, 'SKY SHOT', 92, 96, 28, { weight: 800, spacing: 4, color: C.sky });
  text(ctx, "TODAY'S LEADERBOARD", 92, 165, 56, { weight: 800, shadow: true });
  text(ctx, 'NOW PLAYING', 96, 216, 19, { weight: 800, color: C.dim, spacing: 2 });
  text(ctx, view.nowPlaying ?? 'Idle · Ready for the next player', 280, 216, 27, { weight: 700, color: view.nowPlaying ? C.mint : C.white });

  const listX = 90, listY = 250, listW = 1160, rowH = 61, gap = 7;
  panel(ctx, listX, listY, listW, 62, 18, 'rgba(6,18,42,0.78)');
  text(ctx, 'RANK', 136, listY + 40, 17, { color: C.dim, weight: 800, spacing: 2 });
  text(ctx, 'PLAYER', 250, listY + 40, 17, { color: C.dim, weight: 800, spacing: 2 });
  text(ctx, 'TIER', 455, listY + 40, 17, { color: C.dim, weight: 800, spacing: 2 });
  text(ctx, 'BEST SKILL', 755, listY + 40, 17, { color: C.dim, weight: 800, spacing: 2 });
  text(ctx, 'SCORE', 1208, listY + 40, 17, { color: C.dim, weight: 800, spacing: 2, align: 'right' });

  if (!view.rows.length) {
    panel(ctx, listX, listY + 76, listW, 565, 28);
    text(ctx, "Be the first in today's sky", listX + listW / 2, listY + 340, 44, { weight: 800, align: 'center', shadow: true });
    text(ctx, 'Your run will appear here as soon as you play.', listX + listW / 2, listY + 394, 24, { color: C.dim, align: 'center', weight: 600 });
  } else {
    view.rows.forEach((row, index) => {
      const y = listY + 70 + index * (rowH + gap);
      const accent = MEDALS[index] ?? C.sky;
      ctx.save();
      roundRect(ctx, listX, y, listW, rowH, 16);
      ctx.fillStyle = row.isNew ? 'rgba(13,52,84,0.88)' : 'rgba(6,18,42,0.64)';
      ctx.fill();
      ctx.lineWidth = row.isNew ? 3 : 1.5;
      ctx.strokeStyle = row.isNew ? 'rgba(94,240,193,0.9)' : 'rgba(255,255,255,0.12)';
      if (row.isNew) { ctx.shadowColor = C.mint; ctx.shadowBlur = 24; }
      ctx.stroke();
      ctx.restore();

      text(ctx, String(row.rank).padStart(2, '0'), 136, y + rowH / 2, 27, { color: accent, weight: 800, baseline: 'middle' });
      text(ctx, row.initials, 250, y + rowH / 2, 31, { weight: 800, baseline: 'middle', spacing: 2 });
      text(ctx, row.tier, 455, y + rowH / 2, 22, { color: C.dim, weight: 600, baseline: 'middle' });
      text(ctx, row.bestSkill, 755, y + rowH / 2, 22, { color: accent, weight: 700, baseline: 'middle' });
      text(ctx, fmt(row.score), row.isNew ? 1112 : 1208, y + rowH / 2, 29, { align: 'right', weight: 800, baseline: 'middle' });
      if (row.isNew) {
        roundRect(ctx, 1130, y + 15, 58, 31, 15);
        ctx.fillStyle = 'rgba(94,240,193,0.2)';
        ctx.fill();
        text(ctx, 'NEW', 1159, y + 31, 14, { align: 'center', baseline: 'middle', color: C.mint, weight: 800, spacing: 1 });
      }
    });
  }

  const sideX = 1300, sideY = 250, sideW = 530, sideH = 710;
  panel(ctx, sideX, sideY, sideW, sideH, 28);
  text(ctx, 'TODAY AT THE BOOTH', sideX + 42, sideY + 62, 22, { weight: 800, color: C.sky, spacing: 1 });

  text(ctx, fmt(view.playersToday), sideX + 42, sideY + 157, 64, { weight: 800, shadow: true });
  text(ctx, 'PLAYERS TODAY', sideX + 42, sideY + 196, 18, { weight: 700, color: C.dim, spacing: 2 });

  text(ctx, 'FASTEST REACTION', sideX + 42, sideY + 270, 18, { weight: 800, color: C.dim, spacing: 2 });
  text(ctx, view.fastestReaction ? `${view.fastestReaction.initials}  ·  ${fmt(view.fastestReaction.ms)} ms` : '—', sideX + 42, sideY + 319, 30, { weight: 800 });

  text(ctx, 'ALL-TIME BEST', sideX + 42, sideY + 405, 18, { weight: 800, color: C.dim, spacing: 2 });
  text(ctx, view.allTimeBest ? view.allTimeBest.initials : '—', sideX + 42, sideY + 458, 31, { weight: 800 });
  text(ctx, view.allTimeBest ? fmt(view.allTimeBest.score) : 'No scores yet', sideX + 42, sideY + 505, 26, { weight: 700, color: C.gold });

  panel(ctx, sideX + 30, sideY + 560, sideW - 60, 110, 20, 'rgba(59,184,255,0.1)');
  text(ctx, 'AIM  ·  TRACK  ·  REACT', sideX + sideW / 2, sideY + 608, 17, { align: 'center', color: C.white, weight: 800, spacing: 1 });
  text(ctx, 'Take your shot. Make the board.', sideX + sideW / 2, sideY + 641, 17, { align: 'center', color: C.dim, weight: 600 });

  text(ctx, 'Play at the booth · 90 seconds · three gamer skills', W / 2, H - 36, 20, { align: 'center', color: C.dim, weight: 600 });
}