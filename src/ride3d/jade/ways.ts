/**
 * Where people walk in Jadewater: from the road up to the temple and the shrine, in through the gate of the ninjas' camp, to
 * the tea house, the baths, the carp and the pandas (paths.ts lays what's under their feet).
 */
import type { Door, Paving, Spot, Walk } from '../pathPlan';
import { SITES, type JadeLand, type SiteId } from './land';

/** a spot on a site as its builder has it (stage.ts yard): right of its middle, and toward the road; and the way it looks from there, 0 for the road */
type At = [x: number, z: number, a?: number];

/** the way to a place, from the road to `at` */
interface Way extends Pick<Door, 'half' | 'gate' | 'grand' | 'dark'> {
  to: SiteId;
  at: At;
  paving: Paving;
}

/** the fence before the pandas is this far from the middle of their site, with a way along it for whoever's looking (m) */
const fenceOf = (id: SiteId) => SITES[id].deep - 1;
const VIEWERS_HALF_M = 1.2;
/** where those stand who throw stars, and how far that goes to each side (m) */
const THROW = { z: 9.3, half: 1.25, long: 17 };

const WAYS: Way[] = [
  // up to the great gate, whose lower steps are in the ground
  { to: 'temple', at: [0, 41.4], paving: 'slabs', half: 2.6, grand: true },
  { to: 'shrine', at: [0, 2.3], paving: 'slabs', gate: 'torii', dark: 13 },
  { to: 'lookout', at: [0, 3.2], paving: 'slabs', dark: 9 },
  { to: 'camp', at: [0, 29.7], paving: 'slabs', half: 1.9 },
  { to: 'range', at: [0, THROW.z + THROW.half], paving: 'slabs' },
  { to: 'grove', at: [2, fenceOf('grove') + 3], paving: 'slabs' },
  { to: 'glade', at: [2, fenceOf('glade') + 3], paving: 'slabs' },
  // in between the benches
  { to: 'tea', at: [-12, 1.9, 0.35], paving: 'steps', gate: 'roofed' },
  { to: 'koi', at: [-3, 22.6], paving: 'slabs', gate: 'roofed' },
  { to: 'spring', at: [-15, -1.7], paving: 'flags' },
  { to: 'drill', at: [-3, 7.6], paving: 'steps' },
  { to: 'streamers', at: [-5.5, 9], paving: 'steps' },
  // round the end of the paddies, to the farm behind them
  { to: 'paddies', at: [-70, -8], paving: 'track' },
];

/** along a fence, with both ends in the grass */
const BOTH: Walk['open'] = [true, true];
const WALKS: (Pick<Walk, 'paving' | 'half' | 'open'> & { on: SiteId; from: At; to: At })[] = [
  ...(['grove', 'glade'] as const).map((on) => ({ on, from: [-17, fenceOf(on) + 1.8, Math.PI / 2] as At, to: [18.5, fenceOf(on) + 1.8, Math.PI / 2] as At, paving: 'slabs' as const, half: VIEWERS_HALF_M, open: BOTH })),
  { on: 'range', from: [-THROW.long, THROW.z, Math.PI / 2], to: [THROW.long, THROW.z, Math.PI / 2], paving: 'slabs', half: THROW.half, open: BOTH },
  { on: 'paddies', from: [-70, -8, Math.PI], to: [-53, -17.8, Math.PI / 2], paving: 'track', open: [false, true] },
];

export function jadeWays(jade: JadeLand): { doors: (Door & { d: number })[]; walks: (Walk & { d: number })[] } {
  const spot = (id: SiteId, [x, z, a = 0]: At): Spot => {
    const s = jade.sites[id];
    const side = Math.sign(s.out) || 1;
    // which way the road goes, as someone sees it who looks at it from there
    const [cos, sin] = [Math.cos(a) * side, Math.sin(a) * side];
    return { ...jade.from(id, -side * x, -side * z), dx: s.dz * cos - s.dx * sin, dz: -s.dx * cos - s.dz * sin };
  };
  return {
    doors: WAYS.map(({ to, at, ...dress }) => ({ ...spot(to, at), ...dress, d: SITES[to].d })),
    walks: WALKS.map(({ on, from, to, ...dress }) => ({ from: spot(on, from), to: spot(on, to), ...dress, d: SITES[on].d })),
  };
}
