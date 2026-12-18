import type { SpeedUnit } from './store/persistence';

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

const KM_PER_MILE = 1.609344;

export const speedLabel = (u: SpeedUnit) => (u === 'mph' ? 'mph' : 'km/h');

export function convertSpeed(kph: number, u: SpeedUnit): number {
  return u === 'mph' ? kph / KM_PER_MILE : kph;
}

export const distanceLabel = (u: SpeedUnit) => (u === 'mph' ? 'mi' : 'km');

export function convertDistance(metres: number, u: SpeedUnit): number {
  return u === 'mph' ? metres / 1000 / KM_PER_MILE : metres / 1000;
}

const M_PER_FT = 0.3048;

/** A height climbed, in whole feet or metres to match the rider's units: "102 ft" or "31 m". */
export function fmtClimb(metres: number, u: SpeedUnit): string {
  return u === 'mph' ? `${Math.round(metres / M_PER_FT)} ft` : `${Math.round(metres)} m`;
}

export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

/** Height in whole feet and inches (rounded to the nearest inch). */
export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * CM_PER_INCH;

/** e.g. 5'10" · 180 lb, or 178 cm · 82 kg */
export function fmtBody(heightCm: number, weightKg: number, metric: boolean): string {
  if (metric) return `${Math.round(heightCm)} cm · ${Math.round(weightKg)} kg`;
  const { ft, inch } = cmToFtIn(heightCm);
  return `${ft}'${inch}" · ${Math.round(kgToLb(weightKg))} lb`;
}
