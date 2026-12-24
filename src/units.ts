/** Numbers as the rider reads them: speeds, distances, heights and weights in their units, and times. */

export type SpeedUnit = 'kmh' | 'mph';
/** How height and weight are shown and entered (stored as cm and kg either way). */
export type BodyUnit = 'imperial' | 'metric';

/** The units people use where the browser's language comes from ("en-US"), for a new rider to start with. */
export function unitsFor(language = globalThis.navigator?.language): { speedUnit: SpeedUnit; bodyUnit: BodyUnit } {
  let region: string | undefined;
  try {
    region = new Intl.Locale(language!).maximize().region;
  } catch {
    // no language, or not one the browser knows
  }
  return {
    speedUnit: ['US', 'GB', 'LR', 'MM'].includes(region ?? 'US') ? 'mph' : 'kmh',
    bodyUnit: ['US', 'LR', 'MM'].includes(region ?? 'US') ? 'imperial' : 'metric',
  };
}

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

const KM_PER_MILE = 1.609344;
export const M_PER_MILE = KM_PER_MILE * 1000;

export const speedLabel = (u: SpeedUnit) => (u === 'mph' ? 'mph' : 'km/h');

export function convertSpeed(kph: number, u: SpeedUnit): number {
  return u === 'mph' ? kph / KM_PER_MILE : kph;
}

export const distanceLabel = (u: SpeedUnit) => (u === 'mph' ? 'mi' : 'km');

export function convertDistance(meters: number, u: SpeedUnit): number {
  return u === 'mph' ? meters / 1000 / KM_PER_MILE : meters / 1000;
}

export const M_PER_FT = 0.3048;

/** A height climbed, in whole feet or meters to match the rider's units: "102 ft" or "31 m". */
export const fmtClimb = (meters: number, u: SpeedUnit) => `${Math.round(convertHeight(meters, u))} ${heightLabel(u)}`;
export const heightLabel = (u: SpeedUnit) => (u === 'mph' ? 'ft' : 'm');
export const convertHeight = (meters: number, u: SpeedUnit) => (u === 'mph' ? meters / M_PER_FT : meters);

export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

/** Height in whole feet and inches (rounded to the nearest inch). */
export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / CM_PER_INCH);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * CM_PER_INCH;

/** Seconds as 0:42, 12:04 or 1:05:09. */
export function clock(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
}
