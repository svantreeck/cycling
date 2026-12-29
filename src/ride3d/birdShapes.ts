/**
 * What the birds (birds.ts) look like: a body from ring to ring, a tail, legs to stand on, and wings in two parts that bend
 * at the wrist. They face +z with the middle of the body at 0, and are drawn larger than life, or you'd hardly see them.
 *
 * A wing isn't where it is in the shape, but says how far out along its two parts each corner is (`wing`): the graphics card
 * puts it there, by how the bird holds them at the time.
 */
import * as THREE from 'three/webgpu';

export type BirdKind = 'goose' | 'hawk' | 'crow' | 'swallow' | 'gull' | 'crane' | 'eagle' | 'pigeon';

/** colors on top and underneath */
type Sides = readonly [top: string, under: string];

interface Look {
  /** from the tip of the beak to where the tail begins: how far forward each ring is, how high its middle, half its width and its height (m), and its colors on top and underneath */
  rings: readonly (readonly [z: number, y: number, w: number, h: number, top: string, under?: string])[];
  /** from here to there, half as wide as this at either end (m). Its middle reaches further than its corners by `round`: a fork has less */
  tail: { from: number; to: number; y: number; wide: readonly [number, number]; round: number; colors: Sides };
  wing: {
    /** the shoulder: how far from the middle, how high */
    at: readonly [x: number, y: number];
    /** the wrist is this far out from there, and corners along the wing: how far out, where its front edge is and where its back edge (m) */
    wrist: number;
    edges: readonly (readonly [out: number, front: number, back: number])[];
    /** along its front half, and the long feathers behind */
    front: Sides;
    feathers: Sides;
    /** beyond this it's in these colors */
    tip?: { from: number; colors: Sides };
    /** the last feathers are spread like fingers: so many, up to this long (m) */
    fingers?: readonly [n: number, long: number];
  };
  /** of one that stands on the ground: how long they are, how far apart from the middle, how far forward */
  legs?: { long: number; x: number; z: number; color: string };
}

const LOOKS: Record<BirdKind, Look> = {
  // a Canada goose: a black neck with a white cheek
  goose: {
    rings: [
      [0.88, 0.1, 0.006, 0.006, '#2a2826'],
      [0.78, 0.115, 0.03, 0.03, '#2a2826'],
      [0.72, 0.125, 0.05, 0.054, '#1f1d1c'],
      [0.665, 0.125, 0.056, 0.06, '#1f1d1c', '#f3f0e8'],
      [0.6, 0.115, 0.05, 0.054, '#1f1d1c', '#f3f0e8'],
      [0.56, 0.105, 0.043, 0.046, '#1f1d1c'],
      [0.32, 0.055, 0.044, 0.046, '#1f1d1c'],
      [0.24, 0.035, 0.062, 0.062, '#1f1d1c'],
      [0.23, 0.032, 0.066, 0.066, '#9a876d', '#ddd2bd'],
      [0.08, 0, 0.125, 0.12, '#7a6650', '#cbbda3'],
      [-0.16, -0.01, 0.15, 0.135, '#6d5a46', '#b9a98e'],
      [-0.42, 0.01, 0.105, 0.085, '#5f4f3e', '#f1ede2'],
      [-0.58, 0.025, 0.055, 0.03, '#f1ede2'],
    ],
    tail: { from: -0.56, to: -0.76, y: 0.028, wide: [0.055, 0.125], round: 0.03, colors: ['#25211e', '#f1ede2'] },
    wing: {
      at: [0.1, 0.05],
      wrist: 0.5,
      edges: [[0, 0.13, -0.3], [0.25, 0.17, -0.27], [0.5, 0.2, -0.2], [0.8, 0.12, -0.2], [1.05, 0, -0.18], [1.22, -0.12, -0.19]],
      front: ['#7d6a54', '#8f8474'],
      feathers: ['#483c30', '#6b6156'],
    },
  },
  // a red-tailed hawk: pale from below, with dark edges
  hawk: {
    rings: [
      [0.52, -0.012, 0.006, 0.01, '#3b3836'],
      [0.47, 0.012, 0.026, 0.03, '#d9b34a'],
      [0.44, 0.02, 0.05, 0.052, '#7a4f2f', '#d9c3a0'],
      [0.36, 0.025, 0.062, 0.062, '#7a4f2f', '#e6d6b8'],
      [0.27, 0.012, 0.068, 0.066, '#6d4529', '#e9dcc3'],
      [0.12, 0, 0.115, 0.105, '#5f3d25', '#efe5cf'],
      [-0.06, 0, 0.118, 0.105, '#5a3a24', '#b98f63'],
      [-0.24, 0.005, 0.085, 0.072, '#5a3a24', '#efe5cf'],
      [-0.38, 0.01, 0.045, 0.03, '#6d4529', '#efe5cf'],
    ],
    tail: { from: -0.34, to: -0.66, y: 0.012, wide: [0.045, 0.2], round: 0.05, colors: ['#b8602f', '#e0a679'] },
    wing: {
      at: [0.08, 0.035],
      wrist: 0.48,
      edges: [[0, 0.13, -0.3], [0.24, 0.19, -0.29], [0.48, 0.24, -0.25], [0.72, 0.19, -0.2], [0.9, 0.12, -0.13]],
      front: ['#6d4a2f', '#d3b48c'],
      feathers: ['#4c3423', '#ede0c8'],
      tip: { from: 0.89, colors: ['#33251b', '#3f3128'] },
      fingers: [5, 0.34],
    },
  },
  crow: {
    rings: [
      [0.43, 0, 0.005, 0.007, '#17181b'],
      [0.35, 0.012, 0.02, 0.022, '#17181b'],
      [0.325, 0.018, 0.034, 0.036, '#23252d'],
      [0.27, 0.022, 0.046, 0.046, '#262932'],
      [0.19, 0.012, 0.05, 0.05, '#262932'],
      [0.07, 0, 0.082, 0.078, '#23252d'],
      [-0.08, 0, 0.082, 0.075, '#23252d'],
      [-0.22, 0.004, 0.052, 0.044, '#1f2127'],
      [-0.3, 0.008, 0.03, 0.018, '#1f2127'],
    ],
    tail: { from: -0.27, to: -0.47, y: 0.008, wide: [0.03, 0.085], round: 0.035, colors: ['#1c1d23', '#26282f'] },
    wing: {
      at: [0.055, 0.03],
      wrist: 0.33,
      edges: [[0, 0.09, -0.19], [0.16, 0.13, -0.19], [0.33, 0.16, -0.17], [0.5, 0.11, -0.14], [0.6, 0.06, -0.09]],
      front: ['#2a2d37', '#33363f'],
      feathers: ['#1d1f25', '#40434c'],
      fingers: [5, 0.22],
    },
    legs: { long: 0.13, x: 0.035, z: 0.01, color: '#17181b' },
  },
  // dark blue on top and light below, with a red throat and a long fork for a tail
  swallow: {
    rings: [
      [0.17, 0, 0.004, 0.004, '#20232c'],
      [0.145, 0.004, 0.02, 0.016, '#20232c', '#7e3524'],
      [0.1, 0.006, 0.033, 0.032, '#22356a', '#8f3b26'],
      [0.055, 0.003, 0.038, 0.036, '#28396a', '#f3e6d3'],
      [-0.03, 0, 0.038, 0.034, '#28396a', '#f3e6d3'],
      [-0.11, 0.002, 0.02, 0.016, '#24325c', '#f3e6d3'],
    ],
    tail: { from: -0.1, to: -0.31, y: 0.003, wide: [0.018, 0.075], round: -0.15, colors: ['#20294a', '#565d72'] },
    wing: {
      at: [0.025, 0.012],
      wrist: 0.13,
      edges: [[0, 0.05, -0.055], [0.13, 0.085, -0.045], [0.26, 0.02, -0.075], [0.38, -0.09, -0.115]],
      front: ['#2b4076', '#d9cdbd'],
      feathers: ['#1d2338', '#6a6f7e'],
    },
  },
  // a herring gull: gray wings with black tips
  gull: {
    rings: [
      [0.47, -0.012, 0.005, 0.009, '#d8862a'],
      [0.39, 0.004, 0.019, 0.022, '#efc04a'],
      [0.365, 0.012, 0.038, 0.04, '#fbfbf8'],
      [0.31, 0.018, 0.052, 0.052, '#fbfbf8'],
      [0.22, 0.01, 0.06, 0.058, '#fbfbf8'],
      [0.08, 0, 0.098, 0.094, '#b4bfc9', '#fbfbf8'],
      [-0.08, 0, 0.098, 0.09, '#aab6c1', '#fbfbf8'],
      [-0.24, 0.004, 0.062, 0.052, '#d5dbdf', '#fbfbf8'],
      [-0.34, 0.008, 0.034, 0.022, '#fbfbf8'],
    ],
    tail: { from: -0.31, to: -0.5, y: 0.01, wide: [0.034, 0.095], round: 0.015, colors: ['#fbfbf8', '#f2f3f1'] },
    wing: {
      at: [0.065, 0.035],
      wrist: 0.4,
      edges: [[0, 0.09, -0.17], [0.2, 0.15, -0.15], [0.4, 0.2, -0.09], [0.66, 0.1, -0.1], [0.86, -0.02, -0.13], [1, -0.13, -0.17]],
      front: ['#a9b5c0', '#f4f5f3'],
      feathers: ['#9daab6', '#e4e8ea'],
      tip: { from: 0.8, colors: ['#23252a', '#4a4d53'] },
    },
    legs: { long: 0.12, x: 0.04, z: 0, color: '#e3a08c' },
  },
  // a red-crowned crane: its neck stretched out before it, and its legs behind
  crane: {
    rings: [
      [1.36, 0.02, 0.005, 0.005, '#6f705f'],
      [1.17, 0.045, 0.022, 0.024, '#6f705f'],
      [1.14, 0.052, 0.034, 0.036, '#cf3427', '#2b2b30'],
      [1.07, 0.056, 0.042, 0.044, '#cf3427', '#2b2b30'],
      [1.02, 0.053, 0.036, 0.038, '#f7f6f1'],
      [0.9, 0.045, 0.028, 0.03, '#77777a', '#222226'],
      [0.6, 0.02, 0.03, 0.032, '#77777a', '#222226'],
      [0.44, 0.012, 0.044, 0.046, '#f7f6f1', '#3a3a40'],
      [0.24, 0, 0.115, 0.11, '#f7f6f1'],
      [-0.02, 0, 0.14, 0.125, '#f7f6f1'],
      [-0.28, 0.005, 0.1, 0.085, '#f7f6f1'],
      [-0.44, 0.008, 0.045, 0.034, '#f7f6f1'],
      // the legs, side by side
      [-0.47, -0.012, 0.032, 0.016, '#34343a'],
      [-0.98, -0.02, 0.024, 0.013, '#34343a'],
      [-1.14, -0.03, 0.03, 0.01, '#34343a'],
    ],
    tail: { from: -0.4, to: -0.62, y: 0.02, wide: [0.05, 0.12], round: 0.03, colors: ['#f7f6f1', '#f7f6f1'] },
    wing: {
      at: [0.1, 0.05],
      wrist: 0.72,
      edges: [[0, 0.17, -0.33], [0.36, 0.23, -0.35], [0.72, 0.27, -0.3], [1.06, 0.2, -0.24], [1.32, 0.09, -0.15]],
      front: ['#fbfaf6', '#fbfaf6'],
      feathers: ['#26262b', '#35353b'],
      tip: { from: 1.02, colors: ['#fbfaf6', '#f3f2ed'] },
      fingers: [5, 0.42],
    },
  },
  // a bald eagle: wings like planks, a white head and a white tail
  eagle: {
    rings: [
      [0.72, -0.03, 0.008, 0.016, '#e5a92f'],
      [0.64, 0.012, 0.032, 0.042, '#f0bb3e'],
      [0.6, 0.02, 0.054, 0.056, '#fbf9f3'],
      [0.5, 0.026, 0.074, 0.072, '#fbf9f3'],
      [0.37, 0.014, 0.084, 0.08, '#fbf9f3'],
      [0.33, 0.01, 0.096, 0.092, '#4b3524'],
      [0.14, 0, 0.145, 0.13, '#453020'],
      [-0.1, 0, 0.142, 0.125, '#402c1e'],
      [-0.32, 0.006, 0.098, 0.082, '#3c2a1c'],
      [-0.46, 0.012, 0.055, 0.036, '#fbf9f3'],
    ],
    tail: { from: -0.42, to: -0.78, y: 0.014, wide: [0.055, 0.2], round: 0.06, colors: ['#fbf9f3', '#f0ede4'] },
    wing: {
      at: [0.1, 0.045],
      wrist: 0.66,
      edges: [[0, 0.17, -0.35], [0.33, 0.24, -0.37], [0.66, 0.29, -0.33], [0.96, 0.25, -0.29], [1.2, 0.17, -0.2]],
      front: ['#553c29', '#4a3524'],
      feathers: ['#38281b', '#5b4937'],
      tip: { from: 1.19, colors: ['#2a1e15', '#33271d'] },
      fingers: [6, 0.46],
    },
  },
  pigeon: {
    rings: [
      [0.24, 0.012, 0.004, 0.005, '#4a4a4c'],
      [0.205, 0.022, 0.013, 0.014, '#5d5f63'],
      [0.19, 0.028, 0.026, 0.027, '#56646f'],
      [0.155, 0.03, 0.033, 0.033, '#5a6a75'],
      [0.11, 0.016, 0.037, 0.037, '#4d7264', '#6f5f80'],
      [0.03, 0, 0.066, 0.063, '#a5b0bc', '#8d98a6'],
      [-0.06, 0, 0.066, 0.06, '#b0bac5', '#95a0ad'],
      [-0.14, 0.003, 0.043, 0.036, '#e6eaed', '#95a0ad'],
      [-0.19, 0.005, 0.026, 0.016, '#a3adb8'],
    ],
    tail: { from: -0.17, to: -0.31, y: 0.006, wide: [0.026, 0.068], round: 0.012, colors: ['#6d7681', '#8a939e'] },
    wing: {
      at: [0.045, 0.026],
      wrist: 0.18,
      edges: [[0, 0.06, -0.13], [0.09, 0.09, -0.125], [0.18, 0.11, -0.1], [0.29, 0.05, -0.09], [0.4, -0.05, -0.105]],
      front: ['#b3bdc8', '#eef1f4'],
      feathers: ['#737d89', '#c9d0d8'],
      tip: { from: 0.28, colors: ['#5d6672', '#aab3bd'] },
    },
    legs: { long: 0.055, x: 0.024, z: 0, color: '#c4574a' },
  },
};

/** From wing tip to wing tip (m). */
export const spanOf = (kind: BirdKind) => {
  const { at, edges, fingers } = LOOKS[kind].wing;
  return 2 * (at[0] + edges[edges.length - 1][0] + (fingers?.[1] ?? 0));
};
/** How far below the middle of its body its feet are when it stands (m). */
export const standsAt = (kind: BirdKind) => {
  const { rings, legs } = LOOKS[kind];
  const low = Math.max(...rings.map(([, y, , h]) => h - y));
  return low + (legs?.long ?? 0) * 0.8;
};

/** a body has so many sides */
const SIDES = 6;
/** between a wing on top and underneath, or a tail (m) */
const THICK_M = 0.012;
/** how much of a wing from its front edge back is covered in short feathers */
const COVERED = 0.48;

type P = readonly [number, number, number];

class Shape {
  private pos: number[] = [];
  private way: number[] = [];
  private color: number[] = [];
  private wing: number[] = [];
  private idx: number[] = [];

  private corner(p: P, n: P, color: THREE.Color, wing: P = [0, 0, 0]) {
    this.pos.push(...p);
    this.way.push(...n);
    this.color.push(color.r, color.g, color.b);
    this.wing.push(...wing);
    return this.pos.length / 3 - 1;
  }

  /** Rings from front to back, each `SIDES` corners round. */
  body(rings: Look['rings']) {
    const g = new THREE.BufferGeometry();
    const at = rings.flatMap(([z, y, w, h]) => Array.from({ length: SIDES }, (_, k) => {
      const a = ((k + 0.5) / SIDES) * 2 * Math.PI;
      return [w * Math.sin(a), y + h * Math.cos(a), z];
    }));
    const faces: number[] = [];
    for (let i = 1; i < rings.length; i++)
      for (let k = 0; k < SIDES; k++) {
        const [a, b] = [(i - 1) * SIDES + k, (i - 1) * SIDES + ((k + 1) % SIDES)];
        faces.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3)).setIndex(faces);
    g.computeVertexNormals();
    const n = g.getAttribute('normal');
    const from = this.pos.length / 3;
    rings.forEach(([, , , , top, under = top], i) => {
      const colors = [top, under].map((c) => new THREE.Color(c));
      for (let k = 0; k < SIDES; k++) {
        const j = i * SIDES + k;
        const up = Math.cos(((k + 0.5) / SIDES) * 2 * Math.PI);
        this.corner(at[j] as unknown as P, [n.getX(j), n.getY(j), n.getZ(j)], colors[0].clone().lerp(colors[1], 0.5 - up * 0.58));
      }
    });
    this.idx.push(...faces.map((i) => i + from));
  }

  /** Something flat: corners seen from above, going round counterclockwise, in one color on top and another underneath. `lean`: how much it looks forward (−back). */
  flat(corners: { p: P; wing?: P }[], [top, under]: readonly [THREE.Color, THREE.Color], lean = 0) {
    for (const [color, sgn] of [[top, 1], [under, -1]] as const) {
      const of = corners.map(({ p, wing }) => this.corner([p[0], p[1] + (sgn * THICK_M) / 2, p[2]], [0, sgn, lean], color, wing));
      for (let i = 2; i < of.length; i++) this.idx.push(of[0], ...(sgn > 0 ? [of[i - 1], of[i]] : [of[i], of[i - 1]]));
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    for (const [name, of] of [['position', this.pos], ['normal', this.way], ['color', this.color], ['wing', this.wing]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(of, 3));
    return g.setIndex(this.idx);
  }
}

const colorsOf = ([top, under]: Sides) => [new THREE.Color(top), new THREE.Color(under)] as const;

/** One of them. `wing` is how far out along the inner part of its wing a corner is, how far along the outer one, and how far down a leg that folds away. */
export function birdShape(kind: BirdKind) {
  const { rings, tail, wing, legs } = LOOKS[kind];
  const s = new Shape();
  s.body(rings);

  const { from, to, y, wide, round, colors } = tail;
  for (const side of [1, -1]) {
    const half: P[] = [[0, y, from], [side * wide[0], y, from], [side * wide[1], y, to], [0, y, to - round]];
    s.flat((side > 0 ? half : half.reverse()).map((p) => ({ p })), colorsOf(colors));
  }

  const { at, wrist, edges, front, feathers, tip, fingers } = wing;
  for (const side of [1, -1]) {
    /** the corner `out` along the wing, at z */
    const spot = (out: number, z: number): { p: P; wing: P } => ({ p: [side * at[0], at[1], z], wing: [Math.min(out, wrist), Math.max(0, out - wrist), 0] });
    const round = <T,>(all: T[]) => (side > 0 ? all.reverse() : all);
    const mid = ([, a, b]: readonly [number, number, number]) => a + (b - a) * COVERED;
    for (let i = 1; i < edges.length; i++) {
      const [e, f] = [edges[i - 1], edges[i]];
      const own = tip && e[0] >= tip.from - 1e-6 ? tip.colors : undefined;
      s.flat(round([spot(e[0], mid(e)), spot(f[0], mid(f)), spot(f[0], f[1]), spot(e[0], e[1])]), colorsOf(own ?? front), 0.3);
      s.flat(round([spot(e[0], e[2]), spot(f[0], f[2]), spot(f[0], mid(f)), spot(e[0], mid(e))]), colorsOf(own ?? feathers), -0.12);
    }
    if (!fingers) continue;
    const [n, long] = fingers;
    const [out, a, b] = edges[edges.length - 1];
    const each = (a - b) / n;
    for (let k = 0; k < n; k++) {
      const z = a - (k + 0.5) * each;
      const u = k / (n - 1);
      const turn = 0.1 - 0.85 * u;
      // the second one is the longest
      const reach = long * 0.86 * (1 - 0.55 * Math.abs(u - 0.25) ** 1.2);
      const [o, back] = [out + reach * Math.cos(turn), z + reach * Math.sin(turn)];
      s.flat(round([spot(out, z - each * 0.5), spot(o, back - each * 0.34), spot(o, back + each * 0.34), spot(out, z + each * 0.5)]), colorsOf((tip?.colors ?? feathers) as Sides), 0.1);
    }
  }

  if (legs) {
    const color = new THREE.Color(legs.color);
    const [r, foot] = [legs.long * 0.07, legs.long * 0.5];
    for (const side of [1, -1]) {
      const x = side * legs.x;
      const leg = (p: P, down: number) => ({ p, wing: [0, 0, down] as P });
      const top = -LOOKS[kind].rings[Math.floor(rings.length / 2)][3] * 0.7;
      // seen from the front, and from the side; and a foot
      s.flat([leg([x - r, top, legs.z], 0), leg([x + r, top, legs.z], 0), leg([x + r, top, legs.z], legs.long), leg([x - r, top, legs.z], legs.long)], [color, color]);
      s.flat([leg([x, top, legs.z - r], 0), leg([x, top, legs.z + r], 0), leg([x, top, legs.z + r], legs.long), leg([x, top, legs.z - r], legs.long)], [color, color]);
      s.flat([leg([x - r * 3, top, legs.z + foot], legs.long), leg([x + r * 3, top, legs.z + foot], legs.long), leg([x, top, legs.z - r], legs.long)].reverse(), [color, color]);
    }
  }
  return s.build();
}
