/** What people wear in the snow and at the beach, and who wears what there. In their own colors (weeble.ts), so no two are alike. */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice } from './egg';
import type { Person } from './folk';
import { BLOB, CYL8, pick, rng, ROCK, SLAB, type Col, type Kit } from './kit';
import type { Outfit } from './outfits';
import { at, band, cap, coat, crown, front, HAT, onBody, onHead, peak, POLE, quilted, scarf, SHIRT, SKIN, sleeves, spot, sunHat } from './tailor';

const WOOL = '#f6f1e4';
const DARK = '#23262f';
const TURN = Math.PI * 2;

// ------------------------------------------------------------ in the snow

/** a ski jacket and trousers, a helmet, and goggles pushed up on it */
function forSkiing(k: Kit) {
  coat(k, '#2c3144', 0, 0.17, 1.05);
  coat(k, SHIRT(), 0.14, NECK, 1.08);
  band(k, SHIRT(0.6), 0.14, 0.17, 1.105);
  // across the chest
  band(k, HAT(), 0.4, 0.465, 1.1);
  band(k, WOOL, 0.385, 0.4, 1.105);
  front(k, DARK, 0.16, 0.54, 0.05, 1.11);
  // the collar up
  k.add(slice(0.52, 0.605, 2, 1.17), SHIRT(0.75));
  sleeves(k, SHIRT(0.92), DARK);
  onHead(k, () => {
    k.add(crown(0, 0.2, 5, 1.42), HAT(), { y: -0.015, sy: 1.24 });
    k.add(crown(0.05, 0.082, 1, 1.5), DARK, { sy: 1.24 });
    k.add(crown(0.026, 0.108, 1, 1.52, [-0.68, 1.36]), WOOL, { sy: 1.24 });
    k.add(crown(0.036, 0.098, 1, 1.57, [-0.6, 1.2]), '#f59b2c', { sy: 1.24 });
  });
  for (const s of [-1, 1]) k.add(ROCK, DARK, { x: s * 0.205, y: 0.765, z: -0.035, sx: 0.08, sy: 0.17, sz: 0.15 });
}

export const snowClothes = {
  /** a quilted jacket, a knitted hat with a bobble, and a scarf that goes with it */
  woolly(k: Kit) {
    quilted(k, SHIRT(), 0.13, 0.56, 4);
    front(k, SHIRT(0.55), 0.14, 0.53, 0.04, 1.16);
    sleeves(k, SHIRT(0.92), HAT(0.8));
    scarf(k, HAT(), WOOL);
    onHead(k, () => {
      k.add(crown(0, 0.2, 4, 1.36), HAT(), { sy: 1.3 });
      // a pattern knitted into it, and the edge turned up
      k.add(crown(0.075, 0.098, 1, 1.42), WOOL, { sy: 1.3 });
      k.add(new THREE.TorusGeometry(0.242, 0.033, 5, 14).rotateX(Math.PI / 2), HAT(0.72), { y: 0.018, sy: 1.5 });
      k.add(BLOB, WOOL, { y: 0.29, sx: 0.14, sy: 0.14, sz: 0.14 });
    });
  },
  /** a long coat with fur along its edges, and a fur hat with its flaps down */
  furs(k: Kit) {
    const [fur, dark] = ['#a07c57', '#7d5c3e'];
    coat(k, SHIRT(0.72), 0.05, NECK, 1.09);
    front(k, fur, 0.06, 0.55, 0.13, 1.12);
    k.add(new THREE.TorusGeometry(reach(0.07) * 1.09, 0.035, 4, 14).rotateX(Math.PI / 2), fur, { y: 0.075 });
    k.add(new THREE.TorusGeometry(reach(NECK) + 0.015, 0.05, 4, 14).rotateX(Math.PI / 2), fur, { y: 0.565 });
    band(k, dark, 0.31, 0.345, 1.14);
    sleeves(k, SHIRT(0.66), dark);
    onHead(k, () => {
      k.add(crown(0, 0.2, 4, 1.42), SHIRT(0.6), { sy: 1.15 });
      k.add(new THREE.TorusGeometry(0.238, 0.05, 5, 14).rotateX(Math.PI / 2), fur, { y: 0.03, sy: 1.35 });
      // turned up in front
      k.add(crown(0.01, 0.14, 2, 1.68, [-0.62, 1.24]), dark, { sy: 1.15 });
    });
    for (const s of [-1, 1]) k.add(BLOB, fur, { x: s * 0.205, y: 0.735, z: -0.03, rz: s * 0.12, sx: 0.085, sy: 0.25, sz: 0.17 });
  },
  /** all in one piece for the little ones, with a hood lined with fur */
  snowsuit(k: Kit) {
    quilted(k, SHIRT(), 0.04, 0.56, 5);
    band(k, DARK, 0, 0.05, 1.12);
    front(k, WOOL, 0.08, 0.54, 0.04, 1.16);
    sleeves(k, SHIRT(0.92), HAT());
    // high enough for the hair
    for (const g of [slice(0.55, 0.82, 4, 1.27, [0.92, TURN - 1.84]), slice(0.82, 1, 4, 1.27)]) k.add(g.translate(0, -0.55, 0), SHIRT(0.92), { y: 0.55, sy: 1.2 });
    k.add(new THREE.TorusGeometry(0.205, 0.052, 5, 18), WOOL, { y: 0.735, z: 0.15, rx: 0.1, sy: 0.88, sz: 1.1 });
  },
  skier: forSkiing,
  /** on the way there or back, with their skis over one shoulder */
  skis(k: Kit) {
    forSkiing(k);
    k.push(-0.235, 0.66, -0.04, 0.12, -0.74);
    for (const s of [-1, 1]) {
      k.push(s * 0.012, 0, s * 0.022);
      k.add(SLAB, HAT(), { sx: 0.072, sy: 1.16, sz: 0.018 });
      for (const y of [-0.4, 0.34, 0.4]) k.add(SLAB, WOOL, { y, sx: 0.074, sy: 0.035, sz: 0.02 });
      // the tips bend apart
      k.add(SLAB, HAT(), { y: 0.61, z: s * 0.018, rx: s * 0.4, sx: 0.072, sy: 0.1, sz: 0.018 });
      k.pop();
    }
    for (const s of [-1, 1]) k.tube(POLE, DARK, at(s * 0.03 - 0.07, -0.42, 0.02), at(s * 0.03 - 0.07, 0.5, 0.02), 0.016);
    k.pop();
  },
} satisfies Record<string, (k: Kit) => void>;

// ------------------------------------------------------------ at the beach

/** how far out swimming shorts reach at the hem, and at the belt */
const [HEM, BELT] = [{ y: 0.125, r: 0.226 }, { y: 0.345, r: 0.264 }];
/** swimming shorts, cut wide, and the legs that come out of them; with a stripe down each side if there's a color for it */
function shorts(k: Kit, color: Col, dark: Col, trim: Col, stripe?: Col) {
  k.add(slice(0, 0.2, 3, 1.03), SKIN());
  const cut = (grow: number, turn: [number, number] = [0, TURN], sides = 14) => {
    const at = [HEM, { y: 0.2, r: 0.251 }, { y: 0.27, r: 0.262 }, BELT].map(({ y, r }) => new THREE.Vector2(r * grow, y));
    return new THREE.LatheGeometry(at, sides, ...turn);
  };
  k.add(cut(1), color);
  k.add(new THREE.RingGeometry(0.17, HEM.r, 14).rotateX(Math.PI / 2), dark, { y: HEM.y });
  // one leg and the other
  for (const mid of [0, Math.PI]) k.add(cut(1.012, [mid - 0.035, 0.07], 1), dark, { y: 0.025, sy: 0.8 });
  if (stripe) for (const mid of [-Math.PI / 2, Math.PI / 2]) k.add(cut(1.008, [mid - 0.16, 0.32], 2), stripe);
  band(k, trim, 0.32, 0.35, 1.075);
}

/** pushed up into the hair */
function sunglasses(k: Kit) {
  onHead(k, () => {
    for (const s of [-1, 1]) k.add(crown(0.045, 0.1, 2, 1.27, [s * 0.4 - 0.3, 0.6]), '#1c1a22', { sy: 1.1 });
    k.add(crown(0.075, 0.09, 1, 1.26), '#1c1a22', { sy: 1.1 });
  });
}

export const beachClothes = {
  trunks(k: Kit) {
    shorts(k, HAT(), HAT(0.6), WOOL, WOOL);
    // tied with a string
    onBody(k, 0.33, 0, 1.1, () => {
      for (const s of [-1, 1]) k.add(SLAB, WOOL, { x: s * 0.014, y: -0.035, rz: s * 0.3, sx: 0.009, sy: 0.07, sz: 0.01 });
    });
    spot(k, SKIN(0.6), 0.4, 0, 0.018, 1.005);
    sunglasses(k);
  },
  /** in one piece, with white spots and a frill, and a flower in the hair */
  swimsuit(k: Kit) {
    k.add(slice(0, 0.2, 3, 1.03), SKIN());
    coat(k, HAT(), 0.16, 0.47, 1.045);
    k.add(new THREE.CylinderGeometry(reach(0.28) * 1.03, reach(0.18) * 1.22, 0.1, 14, 1, true), HAT(0.82), { y: 0.23 });
    for (const mid of [-0.45, 0.45, Math.PI - 0.45, Math.PI + 0.45]) front(k, HAT(), 0.45, 0.585, 0.07, 1.045, mid);
    for (const [i, y] of [0.31, 0.37, 0.43].entries()) for (let j = 0; j < 10; j++) spot(k, WOOL, y, ((j + (i % 2) / 2) / 10) * TURN, 0.036);
    for (let i = 0; i < 5; i++) k.add(ROCK, WOOL, { x: 0.17 + Math.cos(i * 1.257) * 0.038, y: 0.885 + Math.sin(i * 1.257) * 0.038, z: 0.12, sx: 0.05, sy: 0.05, sz: 0.03 });
    k.add(ROCK, '#f2b632', { x: 0.17, y: 0.885, z: 0.137, sx: 0.036, sy: 0.036, sz: 0.025 });
  },
  /** a swimming ring round the middle */
  floating(k: Kit) {
    shorts(k, HAT(0.8), HAT(0.5), HAT(0.8));
    const ring = new THREE.TorusGeometry(0.29, 0.082, 7, 16).rotateX(Math.PI / 2);
    k.add(ring, (x, _, z) => (Math.floor((Math.atan2(x, z) / TURN + 1) * 8) % 2 ? WOOL : HAT()), { y: 0.41, sy: 0.95 });
  },
  /** an open shirt with flowers on it, and a straw hat */
  hawaii(k: Kit) {
    shorts(k, '#e3d0a4', '#b9a274', '#cbb584');
    coat(k, HAT(), 0.23, 0.565, 1.09, 0.42);
    for (const s of [-1, 1]) k.add(BLOB, HAT(0.94), { x: s * (reach(0.47) + 0.015), y: 0.475, z: 0.035, rz: s * 0.35, sx: 0.12, sy: 0.15, sz: 0.16 });
    for (const [i, y] of [0.27, 0.35, 0.43, 0.51].entries()) for (let j = 0; j < 8; j++) spot(k, (i + j) % 3 ? WOOL : '#ffd45e', y, 0.6 + (i % 2) * 0.33 + (j / 8) * (TURN - 1.2), 0.055, 1.1);
    sunHat(k, HAT(0.8), 0.84);
  },
  /** a striped shirt over shorts, and a cap */
  striped(k: Kit) {
    shorts(k, '#4b5d80', '#313d57', '#3f4f70');
    coat(k, WOOL, 0.31, 0.565, 1.08);
    for (const y of [0.325, 0.385, 0.445, 0.505]) band(k, HAT(), y, y + 0.03, 1.092);
    for (const s of [-1, 1]) k.add(BLOB, HAT(), { x: s * (reach(0.47) + 0.015), y: 0.475, z: 0.035, rz: s * 0.35, sx: 0.12, sy: 0.15, sz: 0.16 });
    cap(k, HAT());
    peak(k, HAT(0.7));
  },
  /** one of these keeps an eye on them all */
  lifeguard(k: Kit) {
    shorts(k, '#e23b32', '#9c241f', WOOL);
    k.add(slice(0.33, 0.47, 2, 1.05), WOOL);
    for (const mid of [-0.45, 0.45, Math.PI - 0.45, Math.PI + 0.45]) front(k, WOOL, 0.45, 0.585, 0.1, 1.05, mid);
    onBody(k, 0.41, 0, 1.06, () => {
      for (const [w, h] of [[0.13, 0.042], [0.042, 0.13]]) k.add(SLAB, '#e23b32', { sx: w, sy: h, sz: 0.012 });
    });
    cap(k, '#e23b32');
    peak(k, '#e23b32');
    k.add(CYL8, '#f2b632', { x: -0.1, y: 0.46, z: reach(0.46) + 0.03, rx: Math.PI / 2, sx: 0.05, sy: 0.04, sz: 0.05 });
  },
} satisfies Record<string, (k: Kit) => void>;

// ------------------------------------------------------------ who wears what

/** as much of a person as it takes to dress them */
type Body = Pick<Person, 'size' | 'pose' | 'wears' | 'shirt'>;
const small = ({ size = 1 }: Body) => size < 0.8;

/** Have people put on what suits the snow, but for those who are at work. */
export function forSnow<P extends Body>(people: P[], seed: number): P[] {
  const rand = rng(seed);
  return people.map((p) => {
    const child: Outfit = rand() < 0.75 ? 'snowsuit' : 'woolly';
    // nobody sits down with their skis on their shoulder
    const grown = pick<Outfit>(rand, ['woolly', 'woolly', 'woolly', 'furs', 'skier', p.pose ? 'skier' : 'skis']);
    return { ...p, wears: p.wears ?? (small(p) ? child : grown) };
  });
}

/** no white: it would look like underwear */
const SWIMWEAR = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#8a4fb0', '#f08a3c', '#2fb0a8', '#e87aa4', '#39435c'];

/** Have people put on what suits the beach. Those just `passing` mostly have a shirt on. */
export function forBeach<P extends Body>(people: P[], seed: number, passing = false): P[] {
  const rand = rng(seed);
  return people.map((p) => {
    const [ring, swims, shirt] = [rand(), pick<Outfit>(rand, ['trunks', 'swimsuit']), pick(rand, SWIMWEAR)];
    const strolls = pick<Outfit>(rand, passing ? ['hawaii', 'hawaii', 'swimsuit', 'striped', 'striped'] : ['trunks', 'swimsuit', 'hawaii']);
    const rings = passing ? 0 : p.pose === 'swim' ? (small(p) ? 0.7 : 0.25) : small(p) ? 0.25 : 0;
    const wears = p.wears ?? (ring < rings ? 'floating' : small(p) || p.pose === 'swim' || p.pose === 'lie' ? swims : strolls);
    return { ...p, wears, shirt: p.shirt ?? shirt };
  });
}
