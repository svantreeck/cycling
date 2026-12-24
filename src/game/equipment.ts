/**
 * Bike and kit upgrades, earned one at a time by leveling up, most of them before level 20. Each is a real change that
 * makes the same watts go further: less air drag (position, clothing, helmet, wheels, frame), less rolling resistance
 * (tires) or a more efficient drivetrain (chain, bearings).
 *
 * A Rookie rides sitting up in baggy clothes, on cheap tires with a dirty chain. A Legend has every upgrade. For a
 * 5'10", 180 lb rider at 200 W that's about 30 km/h (18.8 mph) against 35.4 km/h (22 mph); put another way, the
 * Legend matches the Rookie's 200 W speed on about 130 W.
 */

/** What the speed model needs to know about the bike and kit. */
export interface BikeSetup {
  /** drag area relative to a rider on the hoods in tight kit (CdA 0.32 for 5'10", 180 lb) */
  cdaFactor: number;
  /** rolling resistance coefficient */
  crr: number;
  /** drivetrain efficiency */
  eta: number;
}

export interface Upgrade {
  /** the level that brings it */
  level: number;
  name: string;
  icon: string;
  blurb: string;
  /** cda multiplies the drag factor; crr and eta replace the current values */
  effect: { cda?: number; crr?: number; eta?: number };
}

/** Level 1: sitting up, baggy clothes, heavy tires, a dry chain. */
export const ROOKIE_SETUP: BikeSetup = { cdaFactor: 1.25, crr: 0.006, eta: 0.95 };

export const UPGRADES: Upgrade[] = [
  { level: 2, name: 'Clean, lubed chain', icon: '⛓️', blurb: 'Less power lost between pedals and wheel.', effect: { eta: 0.965 } },
  { level: 3, name: 'Road tires', icon: '🛞', blurb: 'Narrower tires at the right pressure roll easier.', effect: { crr: 0.0048 } },
  { level: 5, name: 'Team kit & helmet', icon: '👕', blurb: 'Fitted kit stops flapping in the wind.', effect: { cda: 0.95 } },
  { level: 7, name: 'Bike fit', icon: '📐', blurb: 'A lower, narrower position: less of you in the wind.', effect: { cda: 0.94 } },
  { level: 10, name: 'Aero helmet & deep wheels', icon: '⛑️', blurb: 'Deep-section carbon wheels and a smooth helmet cut through the air.', effect: { cda: 0.94 } },
  { level: 12, name: 'Waxed chain', icon: '🕯️', blurb: 'Lower friction than oil, and it stays clean.', effect: { eta: 0.975 } },
  { level: 15, name: 'Race tires & latex tubes', icon: '🏁', blurb: 'Supple casings waste far less energy.', effect: { crr: 0.0036 } },
  { level: 17, name: 'Skinsuit & shoe covers', icon: '🥇', blurb: 'Every seam smoothed.', effect: { cda: 0.97 } },
  { level: 20, name: 'TT bike & disc wheel', icon: '🚀', blurb: 'Aero bars tuck you in; the disc wheel slices the air.', effect: { cda: 0.92 } },
  { level: 25, name: 'Tubeless race tires', icon: '💨', blurb: 'The fastest-rolling tires there are.', effect: { crr: 0.0031 } },
  { level: 32, name: 'Ceramic bearings & big pulleys', icon: '⚙️', blurb: 'The last few watts of friction, gone.', effect: { eta: 0.98 } },
  { level: 40, name: 'Wind-tunnel position', icon: '🌪️', blurb: 'Fine-tuned in the tunnel, down to the millimeter.', effect: { cda: 0.97 } },
];

const apply = (s: BikeSetup, u: Upgrade): BikeSetup => ({
  cdaFactor: s.cdaFactor * (u.effect.cda ?? 1),
  crr: u.effect.crr ?? s.crr,
  eta: u.effect.eta ?? s.eta,
});

/** The bike and kit a rider at `level` has. */
export function bikeSetupFor(level: number): BikeSetup {
  return UPGRADES.filter((u) => u.level <= level).reduce(apply, ROOKIE_SETUP);
}

/** The next upgrade a rider at `level` can earn, if there is one. */
export const nextUpgrade = (level: number) => UPGRADES.find((u) => u.level > level);

/** The level that has every upgrade. Levels after it change titles and looks, not speed. */
export const FULLY_UPGRADED = UPGRADES[UPGRADES.length - 1].level;

/** Upgrades newly earned going from `from` to `to`. */
export const upgradesReached = (from: number, to: number) => UPGRADES.filter((u) => u.level > from && u.level <= to);
