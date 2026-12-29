/** The cows, horses and deer beside the road, and the ibex up on the climb, standing or with their heads down to graze. */
import * as THREE from 'three/webgpu';
import { BLOB, CONE4, CONE8, cyl, shade, type Col, type Kit, type Paint } from './kit';
import { loft, v } from './riderParts';

const TUBE = cyl(5, 0.36);

/** a point along a body, neck or tail: height, how far forward, and half its width and depth there (m) */
export type Step = [y: number, z: number, w: number, h: number];
/** a point down a leg: height, how far forward of its top, and how thick */
type LegStep = [y: number, z: number, r: number];

interface Build {
  /** tail to chest */
  body: Step[];
  /** shoulders to the back of the head, held up or down to the grass */
  neck: { up: Step[]; down: Step[] };
  /** how far the head tips forward, up or down */
  tilt: { up: number; down: number };
  /** from the back of the head to the nose: how far along, and half its width and depth */
  head: [z: number, w: number, h: number][];
  legs: { x: number; front: number; back: number; fore: LegStep[]; hind: LegStep[] };
  /** where the tail starts, and its shape */
  tail: Step[];
}

const COW: Build = {
  body: [[1.3, -1, 0.1, 0.12], [1.23, -0.93, 0.32, 0.33], [1.14, -0.62, 0.43, 0.45], [1.07, -0.32, 0.49, 0.51], [1.04, -0.05, 0.5, 0.54], [1.06, 0.3, 0.47, 0.52], [1.12, 0.66, 0.37, 0.46], [1.19, 0.95, 0.2, 0.27]],
  neck: { up: [[1.2, 0.7, 0.27, 0.39], [1.33, 0.95, 0.2, 0.29], [1.45, 1.14, 0.15, 0.2]], down: [[1.16, 0.7, 0.27, 0.38], [0.98, 0.98, 0.2, 0.29], [0.76, 1.18, 0.15, 0.2]] },
  tilt: { up: 0.55, down: 1.15 },
  head: [[-0.08, 0.09, 0.1], [0.06, 0.16, 0.165], [0.2, 0.155, 0.155], [0.4, 0.11, 0.115], [0.5, 0.13, 0.115], [0.57, 0.08, 0.07]],
  legs: {
    x: 0.25,
    front: 0.68,
    back: -0.72,
    fore: [[1.02, 0, 0.15], [0.64, 0.01, 0.09], [0.52, 0.02, 0.085], [0.2, 0, 0.06], [0.1, 0.01, 0.08], [0, 0.03, 0.09]],
    hind: [[1.08, -0.02, 0.22], [0.76, 0.04, 0.14], [0.52, -0.1, 0.08], [0.22, -0.06, 0.06], [0.1, -0.04, 0.08], [0, -0.02, 0.09]],
  },
  tail: [[1.36, -0.96, 0.035, 0.035], [1.2, -1.06, 0.03, 0.03], [0.76, -1.08, 0.025, 0.025], [0.62, -1.08, 0.06, 0.06], [0.42, -1.07, 0.02, 0.02]],
};
/** (the knights' own are drawn from it too, in faire/horse.ts) */
export const HORSE: Build = {
  body: [[1.42, -0.92, 0.08, 0.1], [1.37, -0.85, 0.22, 0.24], [1.31, -0.6, 0.3, 0.33], [1.25, -0.2, 0.31, 0.33], [1.24, 0.2, 0.29, 0.35], [1.3, 0.56, 0.25, 0.37], [1.36, 0.82, 0.14, 0.22]],
  neck: { up: [[1.38, 0.52, 0.19, 0.36], [1.63, 0.8, 0.125, 0.25], [1.87, 1, 0.095, 0.17], [2.03, 1.13, 0.08, 0.12]], down: [[1.32, 0.58, 0.19, 0.34], [1.15, 0.98, 0.125, 0.24], [0.94, 1.25, 0.095, 0.17], [0.76, 1.42, 0.08, 0.12]] },
  tilt: { up: 0.85, down: 1.25 },
  head: [[-0.07, 0.06, 0.08], [0.04, 0.1, 0.14], [0.18, 0.105, 0.15], [0.42, 0.07, 0.09], [0.6, 0.078, 0.082], [0.69, 0.05, 0.05]],
  legs: {
    x: 0.17,
    front: 0.6,
    back: -0.62,
    fore: [[1.18, 0, 0.14], [0.74, 0.01, 0.075], [0.62, 0.015, 0.07], [0.28, 0, 0.045], [0.15, 0.01, 0.055], [0.08, 0.03, 0.062], [0, 0.05, 0.08]],
    hind: [[1.24, 0, 0.22], [0.88, 0.05, 0.13], [0.63, -0.1, 0.066], [0.28, -0.06, 0.046], [0.15, -0.04, 0.056], [0.08, -0.02, 0.062], [0, 0, 0.08]],
  },
  tail: [[1.46, -0.88, 0.04, 0.04], [1.38, -1.02, 0.06, 0.06], [1.02, -1.12, 0.085, 0.08], [0.66, -1.1, 0.07, 0.07], [0.42, -1.06, 0.015, 0.015]],
};
const DEER: Build = {
  body: [[1.16, -0.6, 0.06, 0.08], [1.13, -0.54, 0.15, 0.17], [1.09, -0.36, 0.2, 0.23], [1.05, -0.05, 0.2, 0.23], [1.07, 0.24, 0.18, 0.24], [1.12, 0.44, 0.13, 0.2], [1.17, 0.56, 0.07, 0.1]],
  neck: { up: [[1.16, 0.34, 0.12, 0.21], [1.37, 0.52, 0.075, 0.13], [1.59, 0.62, 0.055, 0.085]], down: [[1.1, 0.4, 0.12, 0.19], [0.86, 0.7, 0.075, 0.13], [0.56, 0.86, 0.055, 0.085]] },
  tilt: { up: 0.35, down: 1.2 },
  head: [[-0.06, 0.05, 0.06], [0.04, 0.085, 0.1], [0.14, 0.08, 0.09], [0.3, 0.045, 0.055], [0.39, 0.045, 0.045], [0.43, 0.02, 0.02]],
  legs: {
    x: 0.105,
    front: 0.36,
    back: -0.4,
    fore: [[1, 0, 0.095], [0.6, 0.01, 0.05], [0.52, 0.015, 0.046], [0.22, 0, 0.03], [0.08, 0.01, 0.036], [0, 0.025, 0.044]],
    hind: [[1.04, 0, 0.16], [0.76, 0.04, 0.09], [0.54, -0.09, 0.046], [0.24, -0.05, 0.032], [0.08, -0.03, 0.038], [0, -0.01, 0.044]],
  },
  tail: [[1.2, -0.58, 0.05, 0.04], [1.08, -0.66, 0.06, 0.045], [0.96, -0.67, 0.01, 0.01]],
};
/** stocky, on short strong legs */
const IBEX: Build = {
  body: [[1.02, -0.62, 0.06, 0.08], [0.98, -0.55, 0.17, 0.19], [0.93, -0.34, 0.24, 0.27], [0.88, -0.02, 0.26, 0.3], [0.91, 0.28, 0.24, 0.3], [0.97, 0.5, 0.17, 0.25], [1.02, 0.62, 0.08, 0.12]],
  neck: { up: [[1, 0.38, 0.16, 0.25], [1.2, 0.6, 0.12, 0.18], [1.38, 0.74, 0.085, 0.12]], down: [[0.95, 0.42, 0.16, 0.24], [0.72, 0.72, 0.115, 0.17], [0.46, 0.86, 0.08, 0.11]] },
  tilt: { up: 0.5, down: 1.2 },
  head: [[-0.06, 0.06, 0.07], [0.04, 0.095, 0.11], [0.15, 0.085, 0.095], [0.3, 0.055, 0.06], [0.38, 0.055, 0.05], [0.42, 0.025, 0.025]],
  legs: {
    x: 0.14,
    front: 0.38,
    back: -0.4,
    fore: [[0.86, 0, 0.12], [0.5, 0.01, 0.062], [0.42, 0.015, 0.058], [0.18, 0, 0.042], [0.08, 0.01, 0.05], [0, 0.025, 0.058]],
    hind: [[0.92, 0, 0.17], [0.66, 0.04, 0.1], [0.46, -0.08, 0.056], [0.2, -0.045, 0.042], [0.08, -0.03, 0.05], [0, -0.01, 0.058]],
  },
  tail: [[1.06, -0.6, 0.04, 0.03], [1.11, -0.7, 0.035, 0.03], [1.09, -0.77, 0.01, 0.01]],
};

/** a sled dog, its tail curled over its back */
const DOG: Build = {
  body: [[0.57, -0.41, 0.04, 0.05], [0.54, -0.36, 0.1, 0.115], [0.51, -0.22, 0.13, 0.145], [0.5, 0, 0.14, 0.155], [0.5, 0.18, 0.145, 0.175], [0.53, 0.33, 0.115, 0.155], [0.57, 0.42, 0.05, 0.07]],
  neck: { up: [[0.56, 0.24, 0.115, 0.17], [0.69, 0.37, 0.095, 0.125], [0.79, 0.44, 0.08, 0.095]], down: [[0.56, 0.28, 0.11, 0.15], [0.62, 0.46, 0.09, 0.115], [0.66, 0.56, 0.075, 0.09]] },
  tilt: { up: 0.3, down: 0.25 },
  head: [[-0.05, 0.06, 0.07], [0.03, 0.1, 0.105], [0.11, 0.088, 0.088], [0.17, 0.052, 0.056], [0.26, 0.043, 0.045], [0.3, 0.02, 0.02]],
  legs: {
    x: 0.088,
    front: 0.26,
    back: -0.29,
    fore: [[0.5, 0, 0.07], [0.3, 0.005, 0.04], [0.24, 0.01, 0.036], [0.07, 0, 0.03], [0.03, 0.015, 0.04], [0, 0.03, 0.044]],
    hind: [[0.53, 0, 0.105], [0.36, 0.04, 0.06], [0.22, -0.055, 0.035], [0.07, -0.025, 0.03], [0.03, 0, 0.04], [0, 0.015, 0.044]],
  },
  tail: [[0.6, -0.37, 0.035, 0.035], [0.73, -0.46, 0.055, 0.05], [0.87, -0.4, 0.07, 0.065], [0.9, -0.26, 0.06, 0.055], [0.83, -0.18, 0.015, 0.015]],
};

export interface Beast {
  /** how big it is next to life size; the young are smaller */
  s: number;
  coat: Col;
  /** its second color: a cow's patches, a horse's mane and tail */
  dark?: Col;
  /** patches of its second color */
  patched?: boolean;
  /** white feet */
  socks?: boolean;
  /** a cow's horns, or a stag's antlers */
  horns?: boolean;
  graze?: boolean;
}

/** a rounded shape along a row of steps, up the middle or `x` to the side */
export function along(steps: Step[], seg: number, x = 0) {
  return loft(
    steps.map(([y, z, w, h], i) => {
      const [a, b] = [steps[Math.max(0, i - 1)], steps[Math.min(steps.length - 1, i + 1)]];
      const d = new THREE.Vector2(b[1] - a[1], b[0] - a[0]).normalize();
      return { c: v(x, y, z), a: v(w, 0, 0), b: v(0, d.x * h, -d.y * h) };
    }),
    { seg },
  );
}

/** round spots of a second color, scattered over a body */
function patches(coat: Col, dark: Col, rand: () => number): Paint {
  const spots = Array.from({ length: 5 }, () => [(rand() < 0.5 ? -1 : 1) * 0.4, 1.05 + rand() * 0.4, rand() * 1.9 - 0.95, 0.26 + rand() * 0.2]);
  return (x, y, z) => (spots.some(([a, b, c, r]) => Math.hypot(x - a, y - b, z - c) < r) ? dark : coat);
}

/** What every kind has: a body, a neck and a head, legs and a tail. Leaves the kit's frame at the head, for `more`. */
function build(k: Kit, b: Build, o: Beast, paint: Record<'body' | 'neck' | 'head' | 'legs' | 'tail', Paint>, rand: () => number, more: () => void) {
  const pose = o.graze ? 'down' : 'up';
  const S = { sx: o.s, sy: o.s, sz: o.s };
  k.add(along(b.body, 9), paint.body, S);
  const neck = b.neck[pose];
  k.add(along(neck, 7), paint.neck, S);
  k.add(along(b.tail, 5), paint.tail, S);
  for (const side of [-1, 1])
    for (const [z, leg] of [[b.legs.front, b.legs.fore], [b.legs.back, b.legs.hind]] as const) {
      // each foot a little ahead or behind, as they stand
      const step = (rand() - 0.5) * 0.24;
      const top = leg[0][0];
      k.add(along(leg.map(([y, dz, r]) => [y, z + dz + step * (1 - y / top), r, r]), 5, side * b.legs.x), paint.legs, S);
    }
  const [y, z] = neck[neck.length - 1];
  k.push(0, y * o.s, z * o.s, o.graze ? 0 : (rand() - 0.5) * 0.9, b.tilt[pose]);
  k.add(along(b.head.map(([dz, w, h]) => [0, dz, w, h]), 7), paint.head, S);
  more();
  k.pop();
}

/** Something on the head, given in life-size meters. */
const onHead = (k: Kit, s: number) => ({
  add: (geo: THREE.BufferGeometry, c: Col, x: number, y: number, z: number, size: [number, number, number], rx = 0, rz = 0) =>
    k.add(geo, c, { x: x * s, y: y * s, z: z * s, sx: size[0] * s, sy: size[1] * s, sz: size[2] * s, rx, rz }),
  branch: (c: Col, r: number, ...pts: [number, number, number][]) => {
    for (let i = 1; i < pts.length; i++) k.tube(TUBE, c, v(...pts[i - 1]).multiplyScalar(s), v(...pts[i]).multiplyScalar(s), r * 2 * s);
  },
});

const HOOF = '#2b2523';
const hooves = (leg: Col, from: number, sock?: Col): Paint => (_x, y) => (y < from ? HOOF : sock && y < 0.34 ? sock : leg);

export function cow(k: Kit, o: Beast, rand: () => number) {
  const spots = o.patched && o.dark ? patches(o.coat, o.dark, rand) : o.coat;
  const face = o.patched ? o.dark! : shade(o.coat, 0.82);
  build(k, COW, o, { body: spots, neck: o.patched ? o.dark! : o.coat, head: (_x, _y, z) => (z > 0.42 ? '#d9a79a' : face), legs: hooves(o.coat, 0.09), tail: (_x, y) => (y < 0.7 ? HOOF : o.coat) }, rand, () => {
    const h = onHead(k, o.s);
    for (const side of [-1, 1]) {
      h.add(CONE4, face, side * 0.14, 0.05, 0, [0.1, 0.24, 0.05], 0, -side * 1.75);
      if (o.horns) h.branch('#e6dcc4', 0.024, [side * 0.09, 0.13, 0], [side * 0.22, 0.2, 0], [side * 0.25, 0.32, 0.03]);
    }
  });
  k.add(BLOB, '#e0a79c', { y: 0.7 * o.s, z: -0.5 * o.s, sx: 0.34 * o.s, sy: 0.26 * o.s, sz: 0.4 * o.s });
}

export function horse(k: Kit, o: Beast, rand: () => number) {
  const dark = o.dark ?? shade(o.coat, 0.4);
  const body = o.patched ? patches(o.coat, dark, rand) : o.coat;
  const lower = o.socks ? '#f2ede4' : shade(o.coat, 0.6);
  build(k, HORSE, o, { body, neck: o.coat, head: (_x, _y, z) => (z > 0.55 ? shade(o.coat, 0.55) : o.coat), legs: hooves(o.coat, 0.08, lower), tail: dark }, rand, () => {
    const h = onHead(k, o.s);
    for (const side of [-1, 1]) h.add(CONE4, o.coat, side * 0.055, 0.11, 0.0, [0.07, 0.17, 0.05], -0.5, -side * 0.15);
    // the forelock
    h.add(CONE8, dark, 0, 0.155, 0.2, [0.09, 0.22, 0.06], -1.75);
  });
  // the mane, along the top of the neck
  const neck = HORSE.neck[o.graze ? 'down' : 'up'];
  const crest = neck.map(([y, z, , h], i): Step => {
    const [a, b] = [neck[Math.max(0, i - 1)], neck[Math.min(neck.length - 1, i + 1)]];
    const d = new THREE.Vector2(b[1] - a[1], b[0] - a[0]).normalize();
    return [y + d.x * h * 0.96, z - d.y * h * 0.96, 0.035, i ? 0.11 : 0.05];
  });
  k.add(along(crest, 5), dark, { sx: o.s, sy: o.s, sz: o.s });
}

/** a fleece about 1 m long round its own middle, in locks */
const FLEECE = (() => {
  const g = new THREE.IcosahedronGeometry(0.5, 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const lock = 1 + 0.075 * Math.sin(x * 17 + y * 5) * Math.sin(y * 16 + 1) + 0.075 * Math.sin(z * 15 + x * 6);
    // flat below, and a little narrower toward the front
    p.setXYZ(i, x * lock * (1 - z * 0.18), Math.max(-0.4, y * lock), z * lock);
  }
  g.computeVertexNormals();
  return g;
})();
export type SheepPose = 'graze' | 'up' | 'lie';
/** A sheep 1 m high, which stands on y = 0 facing +z. */
export function sheep(k: Kit, pose: SheepPose, face: Col, wool: Col = '#f1ede4') {
  const down = pose === 'lie' ? 0.42 : 0;
  k.add(FLEECE, (_x, y) => (y < -0.2 ? shade(wool, 0.86) : wool), { y: 0.72 - down, sx: 0.78, sy: 0.74, sz: 1.2 });
  k.add(CONE8, wool, { y: 0.86 - down, z: -0.52, rx: -2.5, sx: 0.17, sy: 0.34, sz: 0.14 });
  if (pose === 'lie') for (const s of [-1, 1]) k.add(BLOB, face, { x: s * 0.2, y: 0.06, z: 0.5, sx: 0.12, sy: 0.12, sz: 0.36 });
  else
    for (const x of [-0.19, 0.19])
      for (const z of [-0.36, 0.34]) {
        k.add(TUBE, face, { x, y: -0.06, z, sx: 0.13, sy: 0.55, sz: 0.13 });
        k.add(BLOB, HOOF, { x, y: 0.01, z: z + 0.02, sx: 0.13, sy: 0.12, sz: 0.16 });
      }
  // the neck and head, up or down to the grass
  const [y, z, tip] = pose === 'graze' ? [0.36, 0.76, 1.15] : [0.98 - down, 0.68, 0.45];
  k.add(BLOB, wool, { y: pose === 'graze' ? 0.62 : 0.86 - down, z: 0.54, rx: pose === 'graze' ? 0.8 : -0.5, sx: 0.4, sy: 0.4, sz: 0.52 });
  k.push(0, y, z, 0, tip);
  k.add(loft([[-0.1, 0.09, 0.1], [0.02, 0.115, 0.12], [0.17, 0.08, 0.09], [0.28, 0.06, 0.055], [0.31, 0.02, 0.02]].map(([at, w, h]) => ({ c: v(0, 0, at), a: v(w, 0, 0), b: v(0, h, 0) })), { seg: 7 }), face);
  k.add(BLOB, wool, { y: 0.09, z: -0.05, sx: 0.24, sy: 0.16, sz: 0.22 });
  for (const s of [-1, 1]) {
    k.add(BLOB, face, { x: s * 0.17, y: 0.02, z: -0.02, rz: s * -0.35, sx: 0.2, sy: 0.06, sz: 0.1 });
    k.add(BLOB, '#b09a62', { x: s * 0.093, y: 0.045, z: 0.08, sx: 0.018, sy: 0.03, sz: 0.035 });
  }
  k.pop();
}

export function deer(k: Kit, o: Beast, rand: () => number) {
  const pale = '#e9dcc4';
  const body: Paint = (_x, y, z) => (z < -0.53 ? pale : y < 0.9 ? shade(o.coat, 1.35) : o.coat);
  build(k, DEER, o, { body, neck: (_x, y, z) => (z > 0.6 && y > 1.2 ? shade(o.coat, 1.25) : o.coat), head: (_x, _y, z) => (z > 0.37 ? HOOF : shade(o.coat, 0.92)), legs: hooves(shade(o.coat, 0.88), 0.06), tail: pale }, rand, () => {
    const h = onHead(k, o.s);
    for (const side of [-1, 1]) {
      h.add(CONE4, shade(o.coat, 0.85), side * 0.07, 0.05, -0.02, [0.1, 0.23, 0.05], -0.35, -side * 1);
      if (!o.horns) continue;
      const beam: [number, number, number][] = [[side * 0.045, 0.08, 0], [side * 0.17, 0.3, -0.16], [side * 0.36, 0.54, -0.12], [side * 0.38, 0.78, 0.06]];
      h.branch('#d9c9a8', 0.022, ...beam);
      h.branch('#d9c9a8', 0.017, beam[1], [side * 0.18, 0.44, 0.08]);
      h.branch('#d9c9a8', 0.017, beam[2], [side * 0.34, 0.74, -0.24]);
      h.branch('#d9c9a8', 0.015, beam[0], [side * 0.07, 0.2, 0.15]);
    }
  });
}

/** An ibex: a billy with long ridged horns that sweep back, and a beard, or (without `horns`) a nanny with short ones. A kid has none yet. */
export function ibex(k: Kit, o: Beast, rand: () => number) {
  const [dark, pale, horn] = [shade(o.coat, 0.5), '#ddd0ba', '#6a5d4e'];
  const body: Paint = (x, y, z) => (z < -0.55 ? pale : y < 0.7 ? pale : y < 0.8 && Math.abs(x) > 0.1 ? dark : y > 1.12 ? shade(o.coat, 0.75) : o.coat);
  const kid = o.s < 0.7;
  build(k, IBEX, o, { body, neck: o.horns ? shade(o.coat, 0.88) : o.coat, head: (_x, y, z) => (z > 0.36 ? HOOF : y < -0.03 && z > 0.12 ? pale : o.coat), legs: hooves(dark, 0.07), tail: dark }, rand, () => {
    const h = onHead(k, o.s);
    for (const side of [-1, 1]) {
      h.add(CONE4, shade(o.coat, 0.85), side * 0.08, 0.03, -0.03, [0.08, 0.2, 0.045], -0.3, -side * 1.35);
      h.add(BLOB, HOOF, side * 0.085, 0.035, 0.13, [0.02, 0.034, 0.036]);
      if (kid) continue;
      const arc: [number, number, number][] = o.horns
        ? [[side * 0.045, 0.07, 0.03], [side * 0.075, 0.3, 0.03], [side * 0.125, 0.5, -0.1], [side * 0.175, 0.61, -0.3], [side * 0.21, 0.6, -0.52], [side * 0.225, 0.48, -0.7]]
        : [[side * 0.04, 0.07, 0.02], [side * 0.06, 0.2, -0.02], [side * 0.08, 0.28, -0.11]];
      for (let i = 1; i < arc.length; i++) {
        const thick = (o.horns ? 0.046 : 0.026) * (1 - (i - 1) / (arc.length + 0.5));
        h.branch(horn, thick, arc[i - 1], arc[i]);
        // knobs along the front of them
        if (o.horns)
          for (const u of [0.3, 0.8]) {
            const at = arc[i].map((c, j) => arc[i - 1][j] + (c - arc[i - 1][j]) * u);
            h.add(BLOB, shade(horn, 1.25), at[0], at[1], at[2], [thick * 2.5, thick * 1.5, thick * 2.5]);
          }
      }
    }
    if (o.horns) h.add(CONE4, dark, 0, -0.03, 0.27, [0.05, 0.24, 0.07], Math.PI - 0.35);
  });
}

/** A sled dog on its feet, facing +z: its coat above, white below and in its face. With its head `down` it's pulling. */
export function dog(k: Kit, { s, coat, down = false }: { s: number; coat: Col; down?: boolean }, rand: () => number) {
  const white = '#f4f1ea';
  const o = { s, coat, graze: down };
  build(k, DOG, o, { body: (_x, y, z) => (y < 0.45 || (z > 0.36 && y < 0.56) ? white : coat), neck: (_x, y, z) => (z > (y - 0.2) * 0.86 ? white : coat), head: (_x, y, z) => (z > 0.27 ? HOOF : y < 0.02 || z > 0.12 ? white : coat), legs: (_x, y) => (y > 0.42 ? coat : white), tail: (_x, y, z) => (z > -0.33 && y > 0.8 ? white : coat) }, rand, () => {
    const h = onHead(k, s);
    for (const side of [-1, 1]) {
      h.add(CONE4, coat, side * 0.058, 0.075, 0.0, [0.075, 0.15, 0.04], -0.1, side * -0.12);
      h.add(BLOB, '#7fb6d9', side * 0.048, 0.045, 0.118, [0.026, 0.024, 0.022]);
      h.add(BLOB, HOOF, side * 0.049, 0.046, 0.126, [0.013, 0.014, 0.014]);
    }
  });
}
