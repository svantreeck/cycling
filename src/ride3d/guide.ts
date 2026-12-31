/** The colors of a road's gradient (%): warm ones uphill, blues downhill, for signs along the road and on the ride's screen. */

/** flat, near enough: up or down by less than this (%) */
const FLAT = 2;
export const isFlat = (g: number) => g >= -FLAT && g < FLAT;

/** The same steps up as down either side of flat, but for the steepest climbs. */
export function gradeColor(g: number) {
  if (g < -8) return '#2a62c9';
  if (g < -5) return '#2f93e0';
  if (g < -FLAT) return '#4fc3f7';
  if (g < FLAT) return '#9ccc65';
  if (g < 5) return '#ffd54f';
  if (g < 8) return '#ff9800';
  return '#e53935';
}
