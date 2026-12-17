/**
 * Virtual gears for free riding on one real gear (e.g. a Zwift Cog).
 *
 * Each gear is a gear ratio: shifting up makes every pedal stroke cover ~7.5% more virtual road, as on a real cassette.
 * The trainer itself only knows its own (fixed-gear) speed, so we ask it for the grade whose resistance at that speed
 * matches what the virtual gear would cost on a flat road. Because air drag grows with the cube of speed, that grade
 * depends on how fast you're going and is re-sent as speed changes. A shift then feels like a real one: about a quarter
 * more effort at the same cadence, and much harder to spin out a big gear.
 *
 * On a route, the road's gradient (scaled by the rider's Climb feel) is added to the virtual road: a gear of ratio k
 * on a slope g costs k·g more per stroke, so a big gear up a hill hurts, as on a real bike.
 *
 * Gear 12 is 1:1 with the trainer. ERG mode ignores gears and gradients. Gears set how riding feels; the speed shown
 * comes from power and the rider's size (physics.ts), as on a real bike, where a gear changes cadence, not speed.
 */

export const GEAR_COUNT = 24;
/** Middle of the cassette, and the 1:1 gear. */
export const DEFAULT_GEAR = 12;
/** Road speed per pedal stroke gained by each shift up. */
export const GEAR_STEP = 1.075;

// The same physics constants are sent to the trainer, so its resistance model and ours agree.
export const CRR = 0.004;
/** wind resistance coefficient, 0.5·ρ·CdA in kg/m (the FTMS default) */
export const CW = 0.51;
/** rider + bike mass the grade is computed for (FTMS has no way to tell the trainer) */
const MASS_KG = 83;
const G = 9.81;
/** Trainer grade limits; KICKRs top out around +20%. */
export const MIN_GRADE = -10;
export const MAX_GRADE = 20;
/** Below this trainer speed (m/s) use this speed for the calculation, so starting from a standstill isn't a wall. */
const MIN_CALC_SPEED = 4;

export const clampGear = (g: number) => Math.min(GEAR_COUNT, Math.max(1, Math.round(g)));

/** Virtual road speed ÷ trainer speed for a gear. */
export const gearRatio = (g: number) => GEAR_STEP ** (clampGear(g) - DEFAULT_GEAR);

/**
 * Grade (percent, 0.1 resolution) to send the trainer so that pedalling at `trainerKph` costs what `gear` would cost
 * on a road of `roadGradePct`. Resistance force on the trainer: m·g·(crr + grade) + cw·v². Power needed in the
 * virtual gear at road speed k·v: (m·g·(crr + road grade) + cw·(k·v)²)·k·v, which the rider delivers at the
 * trainer's speed v.
 */
export function gradeForGear(gear: number, trainerKph: number, roadGradePct = 0): number {
  const v = Math.max(MIN_CALC_SPEED, trainerKph / 3.6);
  const k = gearRatio(gear);
  const roadForce = (MASS_KG * G * (CRR + roadGradePct / 100) + CW * (k * v) ** 2) * k; // power at road speed ÷ trainer speed
  const grade = ((roadForce - CW * v * v) / (MASS_KG * G) - CRR) * 100;
  return Math.round(Math.min(MAX_GRADE, Math.max(MIN_GRADE, grade)) * 10) / 10;
}

/** Sim mode on a route: the road's gradient, softened by the rider's Climb feel (0…1), felt through the current gear. */
export const simGrade = (gear: number, trainerKph: number, roadGradePct: number, climbFeel: number) =>
  gradeForGear(gear, trainerKph, roadGradePct * Math.min(1, Math.max(0, climbFeel)));
