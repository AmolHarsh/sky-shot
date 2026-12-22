export const ATTRACT_TIMING = {
  titleMs: 8_000,
  howMs: 12_000,
  challengeMs: 8_000,
  beatMs: 4_000,
  fadeMs: 400,
  loopMs: 28_000,
} as const;

export type AttractSlide = 'title' | 'flick' | 'track' | 'react' | 'challenge';
export type ReactDemoPhase = 'wait' | 'flash' | 'result';

const REACT_DEMO_WAIT_MS = 900;
const REACT_DEMO_FLASH_END_MS = 1120;

const HOW_START_MS = ATTRACT_TIMING.titleMs;
const CHALLENGE_START_MS = HOW_START_MS + ATTRACT_TIMING.howMs;

function loopTime(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return ((elapsedMs % ATTRACT_TIMING.loopMs) + ATTRACT_TIMING.loopMs) % ATTRACT_TIMING.loopMs;
}

export function attractSlideAt(elapsedMs: number): AttractSlide {
  const t = loopTime(elapsedMs);
  if (t < ATTRACT_TIMING.titleMs) return 'title';
  if (t < HOW_START_MS + ATTRACT_TIMING.beatMs) return 'flick';
  if (t < HOW_START_MS + ATTRACT_TIMING.beatMs * 2) return 'track';
  if (t < CHALLENGE_START_MS) return 'react';
  return 'challenge';
}

export function attractElapsedAt(elapsedMs: number): number {
  const t = loopTime(elapsedMs);
  if (t < ATTRACT_TIMING.titleMs) return t;
  if (t < CHALLENGE_START_MS) return (t - HOW_START_MS) % ATTRACT_TIMING.beatMs;
  return t - CHALLENGE_START_MS;
}

export function attractProgressAt(elapsedMs: number): number {
  const slide = attractSlideAt(elapsedMs);
  const duration = slide === 'title' ? ATTRACT_TIMING.titleMs
    : slide === 'challenge' ? ATTRACT_TIMING.challengeMs
      : ATTRACT_TIMING.beatMs;
  return attractElapsedAt(elapsedMs) / duration;
}

export function reactDemoPhaseAt(elapsedMs: number): ReactDemoPhase {
  const t = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (t < REACT_DEMO_WAIT_MS) return 'wait';
  if (t < REACT_DEMO_FLASH_END_MS) return 'flash';
  return 'result';
}