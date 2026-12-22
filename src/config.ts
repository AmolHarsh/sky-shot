/** Logical play field. The canvas is scaled to fit any booth screen, so all game maths uses these units. */
export const W = 1920;
export const H = 1080;

/** Where targets may appear: clear of the top bar (HUD) and the screen edges. */
export const FIELD = { x0: 170, y0: 210, x1: W - 170, y1: H - 120 };

export const TIMING = {
  /** Title card plus 3-2-1 before each round. */
  introMs: 2600,
  flickMs: 25_000,
  trackMs: 20_000,
  /** Grace period at the start of tracking, while the player finds the target. */
  trackGraceMs: 600,
  reactTrials: 5,
  reactMinDelayMs: 1100,
  reactMaxDelayMs: 2800,
  /** A trial with no click this long after the flash counts as missed. */
  reactTimeoutMs: 1500,
  /** Pause showing each reaction time before the next trial. */
  reactShowMs: 850,
  /** Clicks before the flash; after this many the trial is skipped so the line keeps moving. */
  reactMaxEarly: 2,
  /** Nobody touched the mouse this long during a run: they walked away, so reset for the next fan. */
  roundIdleMs: 9_000,
  /** Results screen with no input this long: return to the attract screen without saving. */
  resultsIdleMs: 30_000,
  /** "You're #3 today" confirmation. */
  savedMs: 6_500,
} as const;

export const FLICK = {
  /** Target radius shrinks across the round as the difficulty ramps up. */
  radiusStart: 56,
  radiusEnd: 34,
  /** A target that isn't hit in this time drifts away (no points, counted as a timeout). */
  lifeMs: 1700,
  /** New targets appear at least this far from the previous one, so every hit is a real flick. */
  minJump: 360,
  /** Points: a base for the hit plus a speed bonus that falls from fastMs to slowMs. */
  hitBase: 10,
  speedBonus: 25,
  fastMs: 320,
  slowMs: 1150,
  missPenalty: 15,
} as const;

export const TRACK = {
  radiusStart: 70,
  radiusEnd: 46,
  /** Glider speed (path phase per second) at the start and end of the round. */
  speedStart: 0.6,
  speedEnd: 1.5,
  maxPoints: 2000,
} as const;

export const REACT = {
  /** Reaction points: full marks at fastMs or quicker, none at slowMs. */
  maxPoints: 400,
  fastMs: 180,
  slowMs: 550,
  earlyPenalty: 100,
} as const;

/** Sky ranks, lowest to highest, by total score. */
export const TIERS = [
  { name: 'Cumulus', min: 0 },
  { name: 'Stratus', min: 2000 },
  { name: 'Cirrus', min: 3000 },
  { name: 'Jet Stream', min: 4000 },
  { name: "Sky's the Limit", min: 5000 },
] as const;

export type TierName = (typeof TIERS)[number]['name'];
