import { REACT, TIMING, TRACK } from '../config';
import type { RunResult } from './session';

export type Skill = 'flick' | 'track' | 'react';

/**
 * Each skill as a 0..1 grade, so the score card can name a player's strongest and weakest skill.
 * Flick is graded against a strong benchmark of 2,000 points (about two clean hits a second).
 */
export function skillGrades(r: RunResult): Record<Skill, number> {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  return {
    flick: clamp01(r.flick.points / 2000),
    track: clamp01(r.track.points / TRACK.maxPoints),
    react: clamp01(r.react.points / (REACT.maxPoints * TIMING.reactTrials)),
  };
}

const TIPS: Record<Skill, string> = {
  flick: 'Flick tip: move to the target first, then click. Speed comes from not stopping to correct.',
  track: 'Track tip: lead the glider slightly and move from your arm, not your wrist.',
  react: 'React tip: rest your finger on the button and watch the whole sky, not one spot.',
};

/** One short, practical tip for the player's weakest skill. */
export function coachTip(r: RunResult): { weakest: Skill; strongest: Skill; tip: string } {
  const g = skillGrades(r);
  const skills: Skill[] = ['flick', 'track', 'react'];
  const weakest = skills.reduce((a, b) => (g[b] < g[a] ? b : a));
  const strongest = skills.reduce((a, b) => (g[b] > g[a] ? b : a));
  return { weakest, strongest, tip: TIPS[weakest] };
}
