/** How far along an achievement is. */
import type { Achievement } from '../../game/achievements';
import { convertDistance, convertHeight, distanceLabel, heightLabel, type SpeedUnit } from '../../units';

/** "42" and "of 100 mi", in the rider's units. Rounded down, so it never says it's done before it is. */
export function howFar({ need, unit: what }: Achievement, have: number, unit: SpeedUnit): [have: string, of: string] {
  // there's no part of one
  if (need === 1) return ['Not yet', ''];
  const [shown, label] =
    what === 'distance'
      ? [(x: number) => convertDistance(x, unit), ` ${distanceLabel(unit)}`]
      : what === 'height'
        ? [(x: number) => convertHeight(x, unit), ` ${heightLabel(unit)}`]
        : [(x: number) => x, what === '%' ? what : ` ${what}`];
  const said = (x: number) => x.toLocaleString('en-US');
  return [said(Math.floor(shown(Math.min(have, need)) + 1e-6)), `of ${said(Math.round(shown(need)))}${label}`];
}
