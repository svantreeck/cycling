/**
 * Virtual road speed from the rider's power, on a flat road with no wind.
 *
 * Power at the wheel goes into rolling resistance, air drag and speeding up:
 *   P·η = (m·g·Crr + ½·ρ·CdA·v²)·v + d(½·m·v²)/dt
 * so a heavier rider rolls a little slower and carries more momentum (coasts further, takes longer to get going), and
 * a bigger rider pushes more air. Speed is integrated over time, so it builds and fades like a real bike, not jumping
 * with every pedal stroke.
 *
 * Unlike gears.ts (which models what the trainer should *feel* like, using the trainer's fixed assumptions), this is
 * the speed we show, record and export.
 */

export interface Rider {
  heightCm: number;
  weightKg: number;
}

export const BIKE_KG = 9;
const G = 9.81;
/** air density at sea level, 15 °C (kg/m³) */
const RHO = 1.225;
/** rolling resistance of good road tyres on smooth tarmac */
const CRR = 0.004;
/** drivetrain efficiency */
const ETA = 0.976;
/** wheels' rotational inertia, as extra mass when speeding up */
const WHEEL_KG = 1;

/** Reference rider (5'10", 180 lb) on the hoods: a typical road CdA. */
const REF: Rider = { heightCm: 177.8, weightKg: 81.65 };
const REF_CDA = 0.32;

/**
 * Projected frontal area of rider and bike in m² (Bassett et al., 1999: 0.0293·H^0.725·M^0.425 + 0.0604,
 * H in m, M in kg): taller and heavier riders present more area to the wind.
 */
export function frontalArea({ heightCm, weightKg }: Rider): number {
  return 0.0293 * (heightCm / 100) ** 0.725 * weightKg ** 0.425 + 0.0604;
}

/** Drag area (m²) on the hoods, scaled from the reference rider by frontal area. */
export const cdaFor = (r: Rider) => (REF_CDA * frontalArea(r)) / frontalArea(REF);

interface Model {
  mass: number;
  rollN: number;
  /** ½·ρ·CdA */
  k: number;
}

const model = (r: Rider): Model => {
  const mass = r.weightKg + BIKE_KG;
  return { mass, rollN: mass * G * CRR, k: 0.5 * RHO * cdaFor(r) };
};

const resistW = (m: Model, v: number) => (m.rollN + m.k * v * v) * v;

/** Integration step; samples can be seconds apart, so they're split into steps this long. */
const STEP_SEC = 0.25;
/** Below this speed (m/s) a bike with no power is stopped. */
const STOP_MS = 0.3;

/** Speed (m/s) after riding `dtSec` at `powerW`, starting from `v` m/s. */
export function stepSpeed(v: number, powerW: number, dtSec: number, rider: Rider): number {
  const m = model(rider);
  const inertia = m.mass + WHEEL_KG;
  let e = 0.5 * inertia * v * v;
  for (let left = dtSec; left > 0; left -= STEP_SEC) {
    const dt = Math.min(STEP_SEC, left);
    const speed = Math.sqrt((2 * e) / inertia);
    e = Math.max(0, e + (Math.max(0, powerW) * ETA - resistW(m, speed)) * dt);
  }
  const out = Math.sqrt((2 * e) / inertia);
  return powerW <= 0 && out < STOP_MS ? 0 : out;
}

/** The speed (m/s) `powerW` holds steady on the flat: where it exactly balances rolling resistance and drag. */
export function steadySpeed(powerW: number, rider: Rider): number {
  if (powerW <= 0) return 0;
  const m = model(rider);
  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (resistW(m, mid) < powerW * ETA) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
