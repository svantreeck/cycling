/** The stones of the circle: worn round by thousands of years of weather, no two alike. */
import * as THREE from 'three/webgpu';
import { lit, SPAN_M } from '../coverings';
import { rng, type Col, type Kit } from '../kit';
import { boulder } from '../rocks';
import { BARROWS, DOLMEN, RING, type Henge } from './land';

/** how many corners there are round one, and how far up it the rings of them are, from its foot to its top (0…1) */
const ROUND = 14;
const UP = [0, 0.12, 0.3, 0.5, 0.68, 0.83, 0.93, 0.985, 1];
/** how square they are: 2 would be round */
const SQUARE = 3.4;

/** how the weather has worn one: so much narrower at its top, and flat there, to lie a stone on it, or not */
interface Wear {
  taper?: number;
  flat?: boolean;
  /** its lower end shows, too: it lies on the ground, or on others */
  lies?: boolean;
}

/** A stone w × h × d, that stands on y = 0, or goes down into the ground there. Its picture is laid on in meters, from another place for each. */
export function sarsen([w, h, d]: [w: number, h: number, d: number], seed: number, { taper = 0.14, flat = false, lies = false }: Wear = {}) {
  const rand = rng(seed * 131 + 17);
  const [p1, p2, p3, p4, p5] = Array.from({ length: 5 }, () => rand() * Math.PI * 2);
  const [bent, slant] = [(rand() - 0.5) * 0.1, flat || lies ? 0 : (rand() - 0.5) * 0.24];
  const rough = Math.min(0.13, Math.min(w, d) * 0.085);
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (y: number, share: number) => {
    const t = y / h;
    for (let i = 0; i < ROUND; i++) {
      const a = ((i + 0.5) / ROUND) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [u, v] = [Math.sign(c) * Math.abs(c) ** (2 / SQUARE), Math.sign(s) * Math.abs(s) ** (2 / SQUARE)];
      // hollows and bulges, and grooves that the rain has run down
      const worn = Math.sin(2 * a + y * 1.3 + p1) * 0.5 + Math.sin(3 * a - y * 1.9 + p2) * 0.4 + Math.sin(5 * a + y * 0.7 + p3) * 0.3 + Math.sin(y * 2.6 + p4) * 0.35;
      const groove = Math.max(0, Math.sin(6 * a + p5)) * Math.max(0, t - 0.55) * 0.9;
      const k = share * (1 - taper * t);
      const out = (rough * (worn - groove) * share) / Math.sqrt(u * u + v * v);
      const x = u * ((w / 2) * k + out) + bent * h * Math.sin(Math.PI * t) * 0.3;
      pos.push(x, y + slant * x * t ** 4, v * ((d / 2) * k + out));
    }
  };
  /** close it at one end, in a dome so high */
  const close = (at: number, y: number, up: number) => {
    const mid = pos.length / 3;
    let [x, z, lift] = [0, 0, 0];
    for (let i = 0; i < ROUND; i++) [x, lift, z] = [x + pos[(at + i) * 3] / ROUND, lift + (pos[(at + i) * 3 + 1] - y) / ROUND, z + pos[(at + i) * 3 + 2] / ROUND];
    pos.push(x, y + lift + up, z);
    for (let i = 0; i < ROUND; i++) idx.push(...(up > 0 ? [at + ((i + 1) % ROUND), at + i, mid] : [at + i, at + ((i + 1) % ROUND), mid]));
  };
  const edge = Math.min(0.14, w * 0.09, d * 0.12);
  const ends = lies ? [[0, 0.84], [edge * 0.5, 0.94]] : [[0, 1]];
  const rows = [...ends, ...UP.slice(1, -2).map((t) => [t * h, 1]), ...(flat || lies ? [[h - edge * 0.5, 0.95], [h, 0.86]] : [[h * 0.975, 0.93], [h, 0.74]])];
  rows.forEach(([y, share], j) => {
    ring(y, share);
    if (!j) return;
    const [a, b] = [(j - 1) * ROUND, j * ROUND];
    for (let i = 0; i < ROUND; i++) {
      const k = (i + 1) % ROUND;
      idx.push(a + i, b + i, a + k, a + k, b + i, b + k);
    }
  });
  close((rows.length - 1) * ROUND, h, flat || lies ? 0.02 : Math.min(w, d) * 0.13);
  if (lies) close(0, 0, -0.02);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return onFaces(g, rand() * SPAN_M, rand() * SPAN_M);
}

/** Lay a picture on it that's SPAN_M wide: on each triangle from the side it looks to most. */
function onFaces(shape: THREE.BufferGeometry, du: number, dv: number) {
  const g = shape.toNonIndexed();
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const [x, y, z] = [Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)];
    for (let k = i; k < i + 3; k++) uv.set(y > x && y > z ? [p.getX(k) + du, p.getZ(k) + dv] : x > z ? [p.getZ(k) + du, p.getY(k) + dv] : [p.getX(k) + du, p.getY(k) + dv], k * 2);
  }
  for (let k = 0; k < uv.length; k++) uv[k] /= SPAN_M;
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const SARSEN: Col[] = ['#bdb6a8', '#b0aa9d', '#c6bfae', '#a7a297', '#b8ae9c'];
const BLUE: Col[] = ['#808c98', '#8c96a0', '#77838f'];

/** the outer ring: how many places it has, the stones that stand in them, and those that lie by theirs, thrown over */
const PLACES = 20;
export const TALL_M = 4.7;
const STANDING: { i: number; h?: number; lean?: number }[] = [{ i: 18 }, { i: 19 }, { i: 0 }, { i: 1 }, { i: 2 }, { i: 4, h: 3.9, lean: 0.1 }, { i: 6 }, { i: 7 }, { i: 9, h: 4.3, lean: -0.2 }, { i: 11, h: 3.5 }, { i: 13 }, { i: 14 }, { i: 16, h: 4.1, lean: 0.07 }];
const STUMPS = [{ i: 5, h: 1.3 }, { i: 15, h: 0.9 }];
const FALLEN = [{ i: 3, turn: 0.5 }, { i: 10, turn: -0.4 }];
/** a lintel lies from each of these on to the next */
const LINTELS = [18, 19, 0, 1, 6, 13];
/** the five great gates in a horseshoe inside of it, by how far round from its open side: how high each is, and one that has come down (m) */
const GATES = [
  { turn: Math.PI, h: 7.4 },
  { turn: 2.17, h: 6.5 },
  { turn: -2.17, h: 6.5 },
  { turn: -1.2, h: 5.8 },
  { turn: 1.2, h: 5.8, ruined: true },
];
const GATE = { r: 6.5, apart: 1.27, w: 1.95, d: 1.2, lintel: 1.1 };
/** the ring of small ones between the two: how far out it is, how many places it has, and which are empty */
const SMALL = { r: 9.5, n: 13, gone: [0, 2, 4, 9] };

/** draws in the frame of a spot: turned by `way`, where 0 looks to the road and more is the way you ride */
export type Put = (a: number, l: number, way: number, draw: () => void) => void;
/** where someone could bump into one: how far round its middle (m) */
export interface Standing {
  a: number;
  l: number;
  r: number;
}

/** All of them, into a kit whose shapes are smooth. Gives where they stand. */
export function circle(k: Kit, henge: Henge, put: Put): Standing[] {
  const all: Standing[] = [];
  let seed = 0;
  const color = (of: Col[]) => lit({ of: 'rock', color: of[seed % of.length] });
  /** out from the middle by `r`, `turn` round from the open side. Its broad side looks at the middle */
  const at = (r: number, turn: number) => {
    const { a, l } = henge.out(Math.cos(turn) * r, Math.sin(turn) * r);
    return { a, l, way: Math.atan2(a - RING.a, RING.l - l) };
  };
  const stands = ({ a, l, way }: { a: number; l: number; way: number }, size: [number, number, number], { lean = 0, deep = 0.6, of = SARSEN, ...wear }: Wear & { lean?: number; deep?: number; of?: Col[] } = {}) => {
    seed++;
    const [w, h, d] = size;
    put(a, l, way, () => k.add(sarsen([w, h + deep, d], seed, wear), color(of), { y: -deep, rx: lean, rz: lean * 0.4 }));
    all.push({ a, l, r: Math.hypot(w, d) / 2 });
  };
  /** a stone lying along x, its underside at y */
  const lies = ({ a, l, way }: { a: number; l: number; way: number }, [long, high, deep]: [number, number, number], y: number, { of = SARSEN, tip = 0 }: { of?: Col[]; tip?: number } = {}) => {
    seed++;
    const g = sarsen([high, long, deep], seed, { lies: true, taper: 0.03 }).translate(0, -long / 2, 0);
    put(a, l, way, () => k.add(g, color(of), { y: y + high / 2, rz: Math.PI / 2 + tip }));
  };

  // ---- the outer ring
  const place = (i: number, r = RING.r) => at(r, ((i + 0.5) / PLACES) * Math.PI * 2);
  const chord = 2 * RING.r * Math.sin(Math.PI / PLACES);
  const bears = new Set(LINTELS.flatMap((i) => [i, (i + 1) % PLACES]));
  for (const { i, h = TALL_M, lean = 0 } of STANDING) stands(place(i), [2.05 - (h < TALL_M ? 0.2 : 0), h, 1.08], { lean, flat: bears.has(i), taper: bears.has(i) ? 0.08 : 0.2 });
  for (const { i, h } of STUMPS) stands(place(i), [1.8, h, 1], { taper: 0.05 });
  for (const { i, turn } of FALLEN) {
    const p = place(i, RING.r + 1.4);
    lies({ ...p, way: p.way + turn }, [4.1, 0.95, 1.85], -0.25);
    all.push({ a: p.a, l: p.l, r: 2.2 });
  }
  for (const i of LINTELS) lies(at(RING.r * Math.cos(Math.PI / PLACES), ((i + 1) / PLACES) * Math.PI * 2), [chord + 0.45, 0.95, 1.15], TALL_M - 0.02);

  // ---- the horseshoe
  for (const { turn, h, ruined } of GATES) {
    const mid = at(GATE.r, turn);
    const [ca, sl] = [Math.cos(mid.way), Math.sin(mid.way)];
    const beside = (e: number) => ({ a: mid.a + ca * e * GATE.apart, l: mid.l + sl * e * GATE.apart, way: mid.way });
    stands(beside(1), [GATE.w, h, GATE.d], { flat: true, taper: 0.1 });
    if (!ruined) {
      stands(beside(-1), [GATE.w, h, GATE.d], { flat: true, taper: 0.1 });
      lies(mid, [GATE.apart * 2 + GATE.w + 0.1, GATE.lintel, GATE.d + 0.12], h - 0.02);
    } else {
      // the other one lies where it fell, and what they bore leans on it
      stands(beside(-1), [GATE.w, 1.1, GATE.d], { taper: 0.04 });
      const out = at(GATE.r + 2.1, turn - 0.28);
      lies({ ...out, way: out.way + 0.35 }, [4.4, 0.95, 1.15], 0.05, { tip: 0.13 });
      all.push({ a: out.a, l: out.l, r: 2.2 });
    }
  }
  // ---- small blue ones between the two, and the altar in the middle
  for (let i = 0; i < SMALL.n; i++) if (!SMALL.gone.includes(i)) stands(at(SMALL.r, (i / SMALL.n) * Math.PI * 2), [0.85, 1.5 + ((i * 5) % 4) * 0.22, 0.55], { of: BLUE, lean: ((i * 3) % 5) * 0.05 - 0.1, taper: 0.22, deep: 0.4 });
  const altar = at(1.5, Math.PI);
  lies(altar, [4.3, 0.75, 1.35], 0, {});
  all.push({ a: altar.a, l: altar.l, r: 2.1 });

  // ---- the one that stands alone where the avenue comes up, and the pairs along that
  const alone = henge.out(27.5, 5.6);
  stands({ ...alone, way: at(27.5, 0.2).way }, [2.3, 4.5, 1.75], { lean: -0.13, taper: 0.3 });
  return all;
}

/** The stones along the avenue, by pairs: where each is, and how high. */
export function avenue(henge: Henge, { from, to, every, half }: { from: number; to: number; every: number; half: number }) {
  return Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => [-1, 1].map((e) => ({ ...henge.out(from + i * every, e * half), h: 0.95 + ((i * 7 + (e > 0 ? 3 : 0)) % 5) * 0.16 }))).flat();
}

/** the way into each burial mound: it looks at the road, and a little toward who comes along that, from so much of the way out */
const DOOR = { way: -0.5, out: 0.8 };
export const doors = BARROWS.map(({ a, l, r }) => ({ a: a + Math.sin(DOOR.way) * r * DOOR.out, l: l - Math.cos(DOOR.way) * r * DOOR.out, way: DOOR.way }));

/** Those ways in: stones to both sides, one across them, and the dark inside. And the old tomb. */
export function tombs(k: Kit, dark: Kit, put: Put): Standing[] {
  BARROWS.forEach(({ a, l, r }, i) => {
    // the mound's foot is held by a ring of stones, as far round as you see it from the road
    for (let n = -7; n <= 7; n++) {
      const turn = DOOR.way + n * 0.2;
      if (Math.abs(n) > 1) put(a + Math.sin(turn) * (r - 0.3), l - Math.cos(turn) * (r - 0.3), turn, () => boulder(k, lit({ of: 'rock', color: SARSEN[(n + 9 + i) % SARSEN.length] }), { x: 0, z: n * 0.01, y: 0.15, ry: n * 0.7, sx: 1.55, sy: 0.95 + (Math.abs(n * 3) % 4) * 0.12, sz: 0.9 }));
    }
    const { way, ...door } = doors[i];
    put(door.a, door.l, way, () => {
      const h = 1.75;
      const c = (n: number) => lit({ of: 'rock', color: SARSEN[(n + i) % SARSEN.length] });
      for (const e of [-1, 1]) {
        k.add(sarsen([0.75, h + 0.5, 0.95], 40 + i * 10 + e, { flat: true, taper: 0.05 }), c(e + 1), { x: e * 0.98, y: -0.5 });
        // the wings, lower the further out
        for (const n of [0, 1]) k.add(sarsen([1.05, 1.75 - n * 0.55, 0.6], 60 + i * 10 + n * 2 + e, { taper: 0.12 }), c(n), { x: e * (1.9 + n * 1), y: -0.45, z: -0.25 - n * 0.35, ry: e * 0.25 });
      }
      k.add(sarsen([0.62, 3.1, 1.25], 80 + i, { lies: true, taper: 0.03 }).translate(0, -1.55, 0), c(3), { y: h + 0.28, rz: Math.PI / 2 });
      dark.add(new THREE.PlaneGeometry(1.7, h + 0.2), '#191612', { y: h / 2, z: -0.3 });
    });
  });
  // the tomb that has lost its mound
  put(DOLMEN.a, DOLMEN.l, -0.7, () => {
    const c = (n: number) => lit({ of: 'rock', color: SARSEN[n % SARSEN.length] });
    for (const [x, z, h, w, i] of [[-1.15, 0.75, 1.75, 0.8, 1], [1.2, 0.7, 1.9, 0.7, 2], [0.05, -1.15, 1.62, 1, 3]]) k.add(sarsen([w, h + 0.5, 0.62], 90 + i, { taper: 0.18, flat: true }), c(i), { x, y: -0.5, z, ry: x * 0.5 });
    k.add(sarsen([0.72, 3.9, 2.9], 97, { lies: true, taper: 0.12 }).translate(0, -1.95, 0), c(4), { y: 2.12, z: 0.1, rz: Math.PI / 2 + 0.05, rx: 0 });
  });
  return [{ a: DOLMEN.a, l: DOLMEN.l, r: 2.4 }, ...doors.map(({ a, l }) => ({ a, l, r: 2.9 }))];
}
