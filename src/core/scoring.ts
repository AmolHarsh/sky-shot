import { FLICK, REACT, TIERS, TRACK, type TierName } from '../config';
import { clamp } from './math';

/** Points for one flick hit: a base for hitting, plus a speed bonus for getting there fast. */
export function flickHitPoints(timeToHitMs: number): number {
  const speed = clamp((FLICK.slowMs - timeToHitMs) / (FLICK.slowMs - FLICK.fastMs), 0, 1);
  return Math.round(FLICK.hitBase + FLICK.speedBonus * speed);
}

/** Points for the tracking round, from the share of time the cursor stayed on the target (0..1). */
export function trackPoints(onTargetShare: number): number {
  return Math.round(TRACK.maxPoints * clamp(onTargetShare, 0, 1));
}

/** Points for one reaction trial. A missed trial (no click) scores nothing. */
export function reactPoints(reactionMs: number | null): number {
  if (reactionMs === null) return 0;
  return Math.round(REACT.maxPoints * clamp((REACT.slowMs - reactionMs) / (REACT.slowMs - REACT.fastMs), 0, 1));
}

export function tierFor(total: number): { name: TierName; index: number; next?: { name: TierName; min: number } } {
  let index = 0;
  for (let i = 0; i < TIERS.length; i++) if (total >= TIERS[i].min) index = i;
  const next = TIERS[index + 1];
  return { name: TIERS[index].name, index, next: next ? { name: next.name, min: next.min } : undefined };
}
