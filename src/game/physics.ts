/**
 * Virtual road speed from the rider's power, on the road's gradient, with no wind.
 *
 * Power at the wheel goes into rolling resistance, climbing, air drag and speeding up:
 *   P·η = (m·g·(Crr·cosθ + sinθ) + ½·ρ·CdA·v²)·v + d(½·m·v²)/dt
 * Downhill, gravity pushes: the bike speeds up with no power until drag balances it.
 * so a heavier rider rolls a little slower and carries more momentum (coasts further, takes longer to get going), and
 * a bigger rider pushes more air. Speed is integrated over time, so it builds and fades like a real bike, not jumping
 * with every pedal stroke.
 *
 * The bike and kit (equipment.ts, better as the rider levels up) set the drag factor, tires and drivetrain.
 *
 * Unlike gears.ts (which models what the trainer should *feel* like, using the trainer's fixed assumptions), this is
 * the speed we show, record and export.
 */

import type { BikeSetup } from './equipment';

export interface Rider {
  heightCm: number;
  weightKg: number;
}

export const BIKE_KG = 9;
const G = 9.81;
/** air density at sea level, 15 °C (kg/m³) */
const RHO = 1.225;
/** A decent road bike with good tires, ridden on the hoods in tight kit (a mid-tier rider's setup). */
export const REFERENCE_SETUP: BikeSetup = { cdaFactor: 1, crr: 0.004, eta: 0.976 };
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

/** Drag area (m²): the reference rider's, scaled by frontal area and by the bike and kit. */
export const cdaFor = (r: Rider, bike: BikeSetup = REFERENCE_SETUP) => (REF_CDA * bike.cdaFactor * frontalArea(r)) / frontalArea(REF);

interface Model {
  mass: number;
  /** rolling resistance plus gravity along the slope (N); negative on a steep enough descent */
  slopeN: number;
  /** ½·ρ·CdA */
  k: number;
  eta: number;
}

const model = (r: Rider, bike: BikeSetup, gradePct: number): Model => {
  const mass = r.weightKg + BIKE_KG;
  const theta = Math.atan(gradePct / 100);
  return { mass, slopeN: mass * G * (bike.crr * Math.cos(theta) + Math.sin(theta)), k: 0.5 * RHO * cdaFor(r, bike), eta: bike.eta };
};

const resistW = (m: Model, v: number) => (m.slopeN + m.k * v * v) * v;

/** Integration step; samples can be seconds apart, so they're split into steps this long. */
const STEP_SEC = 0.25;
/** Below this speed (m/s) a bike with no power is stopped. */
const STOP_MS = 0.3;

/** Speed (m/s) after riding `dtSec` at `powerW` on a `gradePct` slope, starting from `v` m/s. */
export function stepSpeed(v: number, powerW: number, dtSec: number, rider: Rider, bike: BikeSetup = REFERENCE_SETUP, gradePct = 0): number {
  const m = model(rider, bike, gradePct);
  const inertia = m.mass + WHEEL_KG;
  let e = 0.5 * inertia * v * v;
  for (let left = dtSec; left > 0; left -= STEP_SEC) {
    const dt = Math.min(STEP_SEC, left);
    const speed = Math.sqrt((2 * e) / inertia);
    if (speed < 1) {
      // Near a standstill, step the forces instead of the energy, so gravity can start a stopped bike rolling downhill.
      const force = (Math.max(0, powerW) * m.eta) / Math.max(speed, 1) - m.slopeN - m.k * speed * speed;
      const next = Math.max(0, speed + (force / inertia) * dt);
      e = 0.5 * inertia * next * next;
    } else e = Math.max(0, e + (Math.max(0, powerW) * m.eta - resistW(m, speed)) * dt);
  }
  const out = Math.sqrt((2 * e) / inertia);
  // stopped with no power: stay stopped, unless the road tips you downhill
  return powerW <= 0 && out < STOP_MS && m.slopeN >= 0 ? 0 : out;
}

/** The speed (m/s) `powerW` holds steady on a `gradePct` slope: where it exactly balances resistance, climbing and drag. */
export function steadySpeed(powerW: number, rider: Rider, bike: BikeSetup = REFERENCE_SETUP, gradePct = 0): number {
  const m = model(rider, bike, gradePct);
  if (powerW <= 0 && m.slopeN >= 0) return 0;
  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (resistW(m, mid) < powerW * m.eta) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The power (W) a rider saves at `v` m/s when `saving` (0…1) of their air drag is taken away. */
export const draftedWatts = (v: number, saving: number, rider: Rider, bike: BikeSetup = REFERENCE_SETUP): number => (saving * 0.5 * RHO * cdaFor(rider, bike) * v ** 3) / bike.eta;
