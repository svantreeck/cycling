/**
 * The outline of a pond: a circle, or a few that run into each other. Those a glacier left are long and lie along the
 * road, bending with it, so that there's much more of their water to see as you come up to them than in a round one.
 */
import { smooth } from '../game/ease';
import { routeAt, type Route } from '../game/routes';

export interface Round {
  x: number;
  z: number;
  r: number;
}

/** where two of them meet, the corner between them is filled in over so much (m) */
const MEET_M = 26;
/** the circles of a long pond: how far along the road from its middle, and how large, for a size of 1 */
const LONG: [along: number, r: number][] = [[0, 1], [-1, 0.84], [1, 0.76]];
/** and they lie up to so much nearer the road than the middle one, or further from it */
const ASIDE = 0.16;

/** How far a spot is from the edge of what they make together: less than 0 is within it (m). */
export function edgeOf(rounds: readonly Round[], x: number, z: number) {
  let edge = Infinity;
  for (const o of rounds) {
    const off = Math.hypot(x - o.x, z - o.z) - o.r;
    const near = Math.max(0, 1 - Math.abs(edge - off) / MEET_M);
    edge = Math.min(edge, off) - (near * near * MEET_M) / 4;
  }
  return edge;
}

/** its bed goes down from the first of these at the edge to the second, over the third of its size: how high that is over the water there (m), `edge` from the edge */
const BED = [0.5, -1.8, 0.35];
export const bedOf = (rounds: readonly Round[], edge: number) => BED[0] + (BED[1] - BED[0]) * smooth(-edge / (rounds[0].r * BED[2]));
/** and it's under water from here on, for a size of 1 */
const WET = 0.1045;
/** The circles that make up the water itself, within the edge. */
export const waterOf = (rounds: readonly Round[]) => rounds.map((o) => ({ ...o, r: o.r - rounds[0].r * WET }));

/** How far it is from a spot within them to their edge, the way (dx, dz). */
export function toEdge(rounds: readonly Round[], x: number, z: number, dx: number, dz: number) {
  let [inside, out] = [0, Math.max(...rounds.map((o) => Math.hypot(o.x - x, o.z - z) + o.r)) + MEET_M];
  while (out - inside > 0.05) {
    const mid = (inside + out) / 2;
    if (edgeOf(rounds, x + dx * mid, z + dz * mid) < 0) inside = mid;
    else out = mid;
  }
  return inside;
}

/** The circles of a long pond of that size, whose middle one is `l` meters right of the road at d. */
export function longPond(route: Route, d: number, l: number, size: number, rand: () => number): Round[] {
  return LONG.map(([along, r], i) => {
    const p = routeAt(route, d + along * size);
    const out = l + (i ? (rand() - 0.5) * 2 * ASIDE * size : 0);
    return { x: p.x - p.dz * out, z: p.z + p.dx * out, r: size * r };
  });
}

/** this many angles say how long the edge is from one to the next */
const ANGLES = 96;
/** A pond as it's seen from its middle, turned by `rot` as landmarks are. */
export function outlineOf(rounds: readonly Round[], rot: number) {
  const [{ x, z }] = rounds;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  /** how far it is to the edge at an angle */
  const reach = (a: number) => toEdge(rounds, x, z, Math.cos(a) * c + Math.sin(a) * s, Math.sin(a) * c - Math.cos(a) * s);
  const [step, from] = [(Math.PI * 2) / ANGLES, [0]];
  let last = reach(0);
  for (let i = 1; i <= ANGLES; i++) {
    const r = reach(i * step);
    from.push(from[i - 1] + Math.hypot(r - last, ((r + last) / 2) * step));
    last = r;
  }
  const longM = from[ANGLES];
  /** the spot that's this share of the way round it */
  const rim = (share: number) => {
    let i = 0;
    while (i < ANGLES - 1 && from[i + 1] < share * longM) i++;
    const a = (i + (share * longM - from[i]) / (from[i + 1] - from[i])) * step;
    const r = reach(a);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  };
  return { reach, rim, longM };
}
