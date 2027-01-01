/**
 * The farmland between the landmarks, with crops that suit each map: rapeseed and barley full of poppies in Willow
 * Valley, corn and pumpkins in Emberwood, lavender by the lake, tea in Jadewater. The rows run away from the road. In
 * Hollowbrook, with its corn, beans and barley, they're the front of larger plots (cropland.ts). (The small plots that are
 * landmarks of their own are in fields.ts.)
 */
import * as THREE from 'three/webgpu';
import { smooth } from '../game/ease';
import { routeAt, type Route, type LandId } from '../game/routes';
import { ready } from './book';
import { coveringFor, type Facing } from './coverings';
import { nearOnly } from './far';
import { pick, rng } from './kit';
import { late } from './late';
import { pumpkin } from './pumpkin';
import { moves } from './scenery';
import { eitherSide, extend } from './shaders';
import type { Steps } from './steps';
import { Sweep } from './sweep';
import { cameraPosition, clamp, diffuseColor, distance, Fn, materialReference, mix, positionLocal, positionWorld, referenceAttribute, smoothstep, type Val } from './tsl';

export type Crop = 'rapeseed' | 'poppies' | 'barley' | 'turnips' | 'corn' | 'maize' | 'beans' | 'pumpkins' | 'lavender' | 'tea';
/** the more often one is named, the more of it there is */
export const CROPS: Record<LandId, Crop[]> = {
  valley: ['rapeseed', 'poppies', 'turnips', 'rapeseed', 'barley'],
  rolling: ['maize', 'beans', 'barley'],
  emberwood: ['corn', 'pumpkins', 'corn', 'barley'],
  lake: ['lavender', 'lavender', 'poppies'],
  jade: ['tea'],
};

interface Row {
  /** from one row to the next, how wide each is, and how high (m) */
  every: number;
  wide: number;
  high: number;
  /** how much of its width is left at the top: the less, the more the stalks stand out over it */
  top: number;
  /** how far above the ground the stalks, the flowers and so on begin (m) */
  root: number;
  sides: string[];
  tops: string[];
  /** what a row looks like with those on it, which it's more and more the color of where there are fewer */
  full: string;
  /** and from far off, before any of them has come up: measured, so that the field as a whole keeps its color */
  ripe: string;
  soil: string;
}
// what's tall and thin is mostly stalks, over a low heart that shows from far away: a block as high as the crop looks like a hedge
const ROWS: Record<Crop, Row> = {
  rapeseed: { every: 1.5, wide: 1.2, high: 0.55, top: 0.3, root: 0.12, sides: ['#8aa53c', '#94a83a'], tops: ['#d8c036', '#cdb730', '#dcc845'], full: '#e0ca40', ripe: '#a9af40', soil: '#7a7a3a' },
  barley: { every: 1.35, wide: 1.1, high: 0.42, top: 0.24, root: 0.04, sides: ['#b9964a', '#b08c42'], tops: ['#cdab5c', '#c7a453', '#d3b266'], full: '#dcc07c', ripe: '#f7ca73', soil: '#a08248' },
  poppies: { every: 1.35, wide: 1.1, high: 0.42, top: 0.24, root: 0.04, sides: ['#a3984a', '#998f45'], tops: ['#c4ad5e', '#bba556', '#cbb668'], full: '#cf5a34', ripe: '#f59f58', soil: '#968248' },
  turnips: { every: 1.7, wide: 0.95, high: 0.42, top: 0.64, root: 0.36, sides: ['#4f8a4a', '#588f4a'], tops: ['#6fae5a', '#7ab562', '#65a354'], full: '#7dba62', ripe: '#78b15b', soil: '#80654a' },
  corn: { every: 1.8, wide: 0.7, high: 1.1, top: 0.4, root: 0, sides: ['#8f7d3c', '#857538'], tops: ['#b59a4c', '#a88f45', '#bfa656'], full: '#cbb46a', ripe: '#b9a256', soil: '#6b5238' },
  // still green, in tassel
  maize: { every: 1.8, wide: 0.95, high: 1.3, top: 0.42, root: 0, sides: ['#3f7a34', '#478239'], tops: ['#5f9440', '#6b9c45', '#588c3c'], full: '#7f9f48', ripe: '#668f3e', soil: '#6b5238' },
  // turning, before the leaves fall
  beans: { every: 1.7, wide: 1.1, high: 0.5, top: 0.6, root: 0.4, sides: ['#8f9a3e', '#9aa042'], tops: ['#c2ab42', '#b7a63f', '#cdb148'], full: '#d0b244', ripe: '#c9ae42', soil: '#80654a' },
  // ready to pick: the vines have withered, with bare earth between them
  pumpkins: { every: 2.4, wide: 1, high: 0.22, top: 0.64, root: 0.2, sides: ['#7a6634', '#846c38'], tops: ['#94803f', '#a08945', '#8a803e', '#a87f3a'], full: '#c07a35', ripe: '#a76930', soil: '#6b5238' },
  lavender: { every: 1.9, wide: 1.15, high: 0.75, top: 0.5, root: 0.6, sides: ['#7c8f6a', '#76896a'], tops: ['#8f74c8', '#8468bf', '#9a80d2'], full: '#9c80d4', ripe: '#9a8bb9', soil: '#a08a68' },
  // clipped into long round hedges
  tea: { every: 2.3, wide: 1.6, high: 0.95, top: 0.66, root: 0.86, sides: ['#3f7f3f', '#46883f'], tops: ['#62a848', '#6cb14c', '#5a9f45'], full: '#79bb50', ripe: '#6dac4c', soil: '#7d6a48' },
};

/** the lands with a field here and there: Hollowbrook has a patchwork (patchwork.ts) */
export type FieldLand = Exclude<LandId, 'rolling'>;
/** how far from the road a field begins, and how deep and long they are, and how far it is from one to the next (m) */
const NEAR_L = 14.5;
const DEEP_M = [24, 46];
const LONG_M = [46, 105];
const GAP_M: Record<FieldLand, [number, number]> = { valley: [130, 420], emberwood: [190, 620], lake: [130, 420], jade: [160, 420] };
/** where the room for it is measured (m) */
const CHECK_M = 5;
const LEAST = { long: 34, deep: 15 };

export interface Field {
  crop: Crop;
  side: 1 | -1;
  /** by distance along the road, and from it (m) */
  from: number;
  to: number;
  near: number;
  far: number;
  seed: number;
}

/** `open` says whether a field can go `l` meters right of the road at d. */
export function planFields(id: FieldLand, lengthM: number, open: (d: number, l: number) => boolean): Field[] {
  const crops = CROPS[id];
  const rand = rng(1733);
  const between = ([a, b]: number[]) => a + rand() * (b - a);
  const fields: Field[] = [];
  let n = 0;
  for (const side of [1, -1] as const) {
    let d = between(GAP_M[id]);
    while (d < lengthM - 30) {
      const [long, deep, seed] = [between(LONG_M), between(DEEP_M), Math.floor(rand() * 1e6)];
      // how far back there's room at each step along the road: a field is as deep as the least of them
      const room = (at: number) => {
        let l = NEAR_L;
        while (l <= NEAR_L + deep && open(at, side * l)) l += CHECK_M;
        return l - CHECK_M - NEAR_L;
      };
      let [from, far] = [d, Infinity];
      let to = d;
      for (; to < Math.min(d + long, lengthM - 20); to += CHECK_M) {
        const r = room(to);
        if (r >= LEAST.deep) {
          far = Math.min(far, r);
          continue;
        }
        if (to - from >= LEAST.long) break;
        // start again past whatever is in the way
        [from, far] = [to + CHECK_M, Infinity];
      }
      if (to - from >= LEAST.long + CHECK_M) fields.push({ crop: crops[n++ % crops.length], side, from, to: to - CHECK_M, near: NEAR_L, far: NEAR_L + far, seed });
      d = to + between(GAP_M[id]);
    }
  }
  return fields;
}

/** Is d, l (as in planFields) in one of them, or within `margin` of it? */
export const inField = (fields: Field[], d: number, l: number, margin = 0) =>
  fields.some((f) => l * f.side > f.near - margin && l * f.side < f.far + margin && d > f.from - margin && d < f.to + margin);

/** fields are drawn within this of their middle (m) */
const SEEN_M = 1500;
/**
 * What grows in a field comes up as you get nearer: the first of it this far from where you see it from, and all of it by
 * the second distance (m). From further off the rows have its color, which they lose in the same measure.
 */
const COMES_UP_M = [230, 115] as const;
/** how much of that way each plant takes, one after the other all over the field */
const ONE_TAKES = 0.35;
/** where those stand that are this far off is let go of (m), and worked out anew when you come back: for all of the world it's 50 MB */
const FORGET_M = 400;
/** how much of the color of what grows on them the rows have then */
const RIPE = 0.8;
/** how large they are, out of 1 */
const [LEAST_SIZE, MOST_SIZE] = [0.8, 1.25];
/** how much of all that has come up, so far off: 0…1 */
const comeUp = (away: number) => 1 - smooth((away - COMES_UP_M[1]) / (COMES_UP_M[0] - COMES_UP_M[1]));
const comeUpAt = (at: Val): Val => smoothstep(COMES_UP_M[1], COMES_UP_M[0], distance(at.xz, cameraPosition.xz)).oneMinus();
/** what grows on about so much of a field is drawn, or left out, together (m along the road) */
const PATCH_M = 60;
/** along a row (m) */
const STEP_M = 4;

export interface FarmlandOpts {
  route: Route;
  fields: Field[];
  low: boolean;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
}

/** What grows in a field: each plant comes up out of its row when it's its turn, the largest first. */
const growing = <M extends THREE.Material>(mat: M) => extend(mat, 'growing', { placed: (outOfTheRow ??= upInTurn()) });
let outOfTheRow: Val;
const upInTurn = (): Val =>
  Fn(() => {
    const own = referenceAttribute('instanceMatrix', 'mat4');
    const root = own.element(3).xyz.toVar();
    const turn = own.element(0).xyz.length().sub(MOST_SIZE).div(LEAST_SIZE - MOST_SIZE);
    return mix(root, positionLocal, clamp(comeUpAt(root).mul(1 + ONE_TAKES).sub(turn).div(ONE_TAKES), 0, 1));
  })();

/** Rows that are the color of what grows on them until that has come up. */
function ripening<M extends THREE.Material>(mat: M, full: string) {
  Object.assign(mat, { ripe: new THREE.Color(full) });
  return extend(mat, 'ripening', {
    colored() {
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, materialReference('ripe', 'color'), comeUpAt(positionWorld).oneMinus().mul(RIPE)));
    },
  });
}

export class Farmland {
  readonly group = new THREE.Group();
  private solid = new Map<Crop, THREE.Material>();
  /** lit from above, like the grass (meadow.ts) */
  private stalks = growing(eitherSide(new THREE.MeshLambertMaterial({ vertexColors: true })));
  private round = growing(new THREE.MeshLambertMaterial({ vertexColors: true }));
  /** `shown`: have they been, since they were last let go of? */
  private plants: { mesh: THREE.InstancedMesh; all: number; shown: boolean }[] = [];

  constructor(private o: FarmlandOpts) {}

  *build(): Steps {
    for (const f of this.o.fields) {
      this.field(f);
      yield;
    }
  }

  /** `x`, `z` is where you see it from. The fewer of a field's plants have come up, the fewer are drawn. */
  see(x: number, z: number) {
    for (const p of this.plants) {
      const { mesh, all } = p;
      const { center, radius } = mesh.boundingSphere!;
      // none of them is nearer than that
      const away = Math.hypot(center.x - x, center.z - z) - radius;
      mesh.count = Math.min(all, Math.ceil(all * comeUp(away) * (1 + ONE_TAKES)));
      mesh.visible = mesh.count > 0;
      if (mesh.visible) p.shown = true;
      else if (p.shown && away > FORGET_M) {
        for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) a.dispose();
        p.shown = false;
      }
    }
  }

  /** what the rows of a crop are made of, on low graphics the same for all */
  private rowsOf(crop: Crop) {
    let mat = this.solid.get(crop);
    if (mat) return mat;
    mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    if (!this.o.low) for (const m of [mat, coveringFor(mat, 'leaves', THREE.DoubleSide)]) ripening(m, ROWS[crop].ripe);
    this.solid.set(crop, mat);
    return mat;
  }

  private field(f: Field) {
    const { route, low } = this.o;
    const line = new Sweep({ at: (d) => routeAt(route, d) });
    const plants = ready('rows', () => this.sow(f, line));
    const mesh = line.build(this.rowsOf(f.crop));
    if (mesh) {
      mesh.traverse((m) => {
        m.receiveShadow = !low;
      });
      const p = line.point((f.from + f.to) / 2, (f.side * (f.near + f.far)) / 2, 0);
      this.group.add(nearOnly(mesh, { x: p.x, z: p.z, within: SEEN_M }));
    }
    if (low) return;
    const some = Math.ceil(plants.length / Math.max(1, Math.round((f.to - f.from) / PATCH_M)));
    for (let i = 0; i < plants.length; i += some) {
      const mesh = this.details(f, plants.slice(i, i + some), f.seed + i * 5);
      if (!mesh) continue;
      this.group.add(moves(mesh));
      this.plants.push({ mesh, all: mesh.count, shown: false });
    }
  }

  /** The rows themselves, each put into `line`, and where they are. */
  private sow(f: Field, line: Sweep): Planted[] {
    const { low, ground } = this.o;
    const rand = rng(f.seed);
    const row = ROWS[f.crop];
    const spot = (d: number, out: number, up: number) => {
      const p = line.point(d, f.side * out, 0);
      p.y = ground(p.x, p.z) + up;
      return p;
    };
    const every = row.every * (low ? 1.6 : 1);
    const n = Math.floor((f.to - f.from) / every);
    const wide = row.wide * (low ? 1.6 : 1);
    const leafy = (color: string): Facing => ({ of: 'leaves', color, across: true });
    const [c, full] = [new THREE.Color(), new THREE.Color(row.full)];
    /** a row's color, which takes on that of what grows on it as that gets thinner: on low graphics there's none of it */
    const grown = (color: string, out: number) => {
      const much = low ? 0.7 : 1 - 1 / thinner(f.crop, out - f.near);
      return `#${c.set(color).lerp(full, Math.min(1, much * (0.7 + rand() * 0.6))).getHexString()}`;
    };
    const plants: Planted[] = [];
    for (let i = 0; i <= n; i++) {
      // the ends aren't all in line
      const [mid, a, b] = [f.from + i * every, f.near + rand() * 0.7, f.far - rand() * 1.2].map((x) => Math.round(x * 1024) / 1024);
      const steps = Math.max(4, Math.round((b - a) / STEP_M) + 2);
      const side = leafy(pick(rand, row.sides));
      let last: ReturnType<typeof section> | null = null;
      // rounded off at the ends
      const section = (out: number, end = false) => {
        const h = row.high * (0.82 + rand() * 0.36) * (end ? 0.3 : 1);
        const lean = (rand() - 0.5) * 0.2;
        const half = (wide / 2) * row.top;
        return [spot(mid - wide / 2, out, 0), spot(mid - half + lean, out, h), spot(mid + half + lean, out, h * (0.94 + rand() * 0.12)), spot(mid + wide / 2, out, 0)];
      };
      for (let j = 0; j <= steps; j++) {
        const end = !j || j === steps;
        // the first and the last step are short
        const out = end ? (j ? b : a) : a + 0.55 + ((b - a - 1.1) * (j - 1)) / Math.max(1, steps - 2);
        const now = section(out, end);
        if (last) {
          line.face(last[0], now[0], last[1], now[1], side);
          line.face(last[1], now[1], last[2], now[2], leafy(grown(pick(rand, row.tops), out)));
          line.face(last[2], now[2], last[3], now[3], side);
        }
        if (end) line.face(now[0], now[3], now[1], now[2], side);
        last = now;
      }
      // bare earth between this row and the next, which goes under the grass at its ends
      if (i < n && every - wide > 0.25) {
        const [l0, l1] = [a - 0.5, b + 0.3];
        const m = Math.max(3, Math.round((l1 - l0) / 3)) + 2;
        const across = (j: number): [THREE.Vector3, THREE.Vector3] => {
          const end = !j || j === m;
          const out = end ? (j ? l1 : l0) : l0 + 0.7 + ((l1 - l0 - 1.4) * (j - 1)) / (m - 2);
          const from = wide / 2 + (end ? (every - wide) * 0.28 : 0);
          return [spot(mid + from, out, end ? -0.05 : 0.07), spot(mid + every - from, out, end ? -0.05 : 0.07)];
        };
        for (let j = 0; j < m; j++) {
          const [here, there] = [across(j), across(j + 1)];
          line.face(here[0], there[0], here[1], there[1], row.soil);
        }
      }
      plants.push({ mid, a, b });
    }
    return plants;
  }

  /** The flower heads, the stalks or the pumpkins. There are half a million of them in the world, so where each stands is worked out when you come near (late.ts). */
  private details({ crop, side, near, far }: Field, rows: Planted[], seed: number) {
    // not the one above, which holds on to all that the field was built from
    const { route, ground } = this.o;
    const spot = (d: number, out: number, up: number) => {
      const p = routeAt(route, d);
      const [x, z] = [p.x - p.dz * side * out, p.z + p.dx * side * out];
      return new THREE.Vector3(x, ground(x, z) + up, z);
    };
    const row = ROWS[crop];
    const places = new Float32Array(rows.flatMap(({ mid, a, b }) => [mid, a, b]));
    const all = () => plants(crop, row, places, rng(seed + 1));
    const n = ready('how many', () => {
      let n = 0;
      for (const _ of all()) n++;
      return n;
    });
    if (!n) return null;
    const turn = turns(n);
    const matrices = (to: Float32Array) => {
      const [m, q, e, size, rand] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), rng(seed + 2)];
      let i = 0;
      for (const { d, out, up } of all()) {
        const k = turn(i++);
        const s = MOST_SIZE + ((LEAST_SIZE - MOST_SIZE) * k) / n;
        q.setFromEuler(e.set((rand() - 0.5) * 0.25, rand() * 6.3, (rand() - 0.5) * 0.25, 'YXZ'));
        m.compose(spot(d, out, up), q, size.set(s, s * (0.85 + rand() * 0.3), s)).toArray(to, k * 16);
      }
    };
    const tints = (to: Float32Array) => {
      const rand = rng(seed + 3);
      for (let i = 0; i < n; i++) {
        to.fill(0.86 + rand() * 0.2, i * 3, i * 3 + 3);
        // from deep orange to nearly yellow
        if (crop === 'pumpkins') to[i * 3 + 1] *= 0.78 + rand() ** 2 * 0.75;
      }
    };
    const mesh = new THREE.InstancedMesh(DRAWN[crop](), crop === 'pumpkins' ? this.round : this.stalks, 0);
    [mesh.instanceMatrix, mesh.instanceColor, mesh.count] = [late(n, 16, { fill: matrices, once: true }), late(n, 3, { fill: tints, once: true }), n];
    mesh.receiveShadow = true;
    // three.js would ask for all of it to work this out
    const corners = [rows[0], rows[rows.length >> 1], rows.at(-1)!].flatMap(({ mid }) => [near, (near + far) / 2, far].map((out) => spot(mid, out, 0)));
    mesh.boundingSphere = new THREE.Box3().setFromPoints(corners).expandByScalar(MOST_TALL_M).getBoundingSphere(new THREE.Sphere());
    return mesh;
  }
}

/** a row of a field: where it is along the road, and where it begins and ends across it */
interface Planted {
  mid: number;
  a: number;
  b: number;
}

/** as high as any stands (m) */
const MOST_TALL_M = 3.5;

/** Whose turn it is to come up, of `n`: neighbors at very different times, so that whoever has is spread over all of the field. */
export function turns(n: number) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let step = Math.max(1, Math.round(n * 0.618));
  while (gcd(step, n) > 1) step++;
  return (i: number) => (i * step) % n;
}

/** where they go: thick by the road, and fewer and fewer to the back of the field. `rows` has three numbers for each (see Planted). */
function* plants(crop: Crop, row: Row, rows: Float32Array, rand: () => number) {
  for (let i = 0; i < rows.length; i += 3) {
    const [mid, a, b] = [rows[i], rows[i + 1], rows[i + 2]];
    for (let out = a + rand() * 0.4; out < b - 0.2; out += DETAIL[crop][0] * thinner(crop, out - a) * (0.75 + rand() * 0.5)) {
      const across = (rand() - 0.5) * row.wide * (crop === 'pumpkins' ? 2 : row.root < 0.2 ? 1.15 : 0.6);
      yield { d: mid + across, out, up: row.root };
    }
    // and more at the end by the road, from the ground up
    if (crop !== 'pumpkins' && crop !== 'turnips') for (let i = 0; i < 6; i++) yield { d: mid + ((i + rand()) / 6 - 0.5) * row.every, out: a - 0.15 + rand() * 0.5, up: row.root < 0.2 ? row.root : row.high * (0.05 + (i % 3) * 0.24) };
  }
}

/** how close together along a row by the road, and how far in there are about half as many (m) */
const DETAIL: Record<Crop, [number, number]> = { poppies: [0.34, 26], rapeseed: [0.38, 24], barley: [0.34, 24], turnips: [0.8, 14], corn: [0.62, 16], maize: [0.62, 16], beans: [0.55, 16], pumpkins: [1.2, 46], lavender: [0.5, 15], tea: [0.5, 15] };
/** so many times as far apart as by the road, `far` into a field (m) */
const thinner = (crop: Crop, far: number) => {
  const t = Math.max(0, far / DETAIL[crop][1]);
  return 1 + t * 1.2 + Math.max(0, t - 0.7) ** 2 * 1.5;
};

/** a shape from triangles, each a color and three corners, lit from above */
export function drawn(tris: [string, ...[number, number, number][]][]) {
  const [pos, col]: number[][] = [[], []];
  const c = new THREE.Color();
  for (const [color, ...corners] of tris) {
    c.set(color);
    for (const p of corners) {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
export type Tri = [string, ...[number, number, number][]];

/** `n` blades from one root, each leaning its own way */
const blades = (n: number, colors: string[], tall: number, out: number, wide: number): Tri[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const h = tall * (0.75 + ((i * 7) % 4) * 0.09);
    return [colors[i % colors.length], [-z * wide, 0, x * wide], [z * wide, 0, -x * wide], [x * out, h, z * out]];
  });

/** higher up */
const raised = (tris: Tri[], up: number) => tris.map(([c, ...p]) => [c, ...p.map(([x, y, z]) => [x, y + up, z])] as Tri);

/** ripe barley from the ground up: thin stalks, each with a heavy ear that nods outward */
export function grain(n: number): Tri[] {
  return Array.from({ length: n }, (_, i): Tri[] => {
    const a = i * 2.4;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const out = 0.1 + (i % 3) * 0.08;
    const h = 0.66 + ((i * 5) % 4) * 0.06;
    const [stalk, ear] = [['#c4a254', '#b99748', '#cfae62'][i % 3], ['#ecd290', '#e2c274', '#f0daa0'][i % 3]];
    const neck: [number, number, number] = [x * out, h, z * out];
    const tip: [number, number, number] = [x * (out + 0.16), h + 0.1, z * (out + 0.16)];
    const wide = 0.045;
    return [
      [stalk, [-z * 0.022, 0, x * 0.022], [z * 0.022, 0, -x * 0.022], neck],
      [ear, neck, [(neck[0] + tip[0]) / 2 - z * wide, h + 0.1, (neck[2] + tip[2]) / 2 + x * wide], tip],
      [ear, neck, tip, [(neck[0] + tip[0]) / 2 + z * wide, h + 0.1, (neck[2] + tip[2]) / 2 - x * wide]],
    ];
  }).flat();
}

/** a stalk of corn 2.2 m tall with long leaves that arch over, and its tassel */
function stalk(stem: string, leaves: string[], tassel: string) {
  const tris: Tri[] = [[stem, [-0.04, 0, 0], [0.04, 0, 0], [0, 2.1, 0]], [stem, [0, 0, -0.04], [0, 0, 0.04], [0, 2.1, 0]]];
  for (let i = 0; i < 6; i++) {
    const [a, y, long] = [i * 2.4, 0.45 + i * 0.24, 0.62 - i * 0.04];
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const bend: [number, number, number] = [x * long * 0.6, y + 0.36, z * long * 0.6];
    const c = leaves[i % 3];
    tris.push([c, [-z * 0.06, y, x * 0.06], [z * 0.06, y, -x * 0.06], bend], [c, [bend[0] - z * 0.07, bend[1], bend[2] + x * 0.07], [bend[0] + z * 0.07, bend[1], bend[2] - x * 0.07], [x * long * 1.15, y + 0.12, z * long * 1.15]]);
  }
  return drawn([...tris, ...raised(blades(3, [tassel], 0.4, 0.12, 0.03), 2)]);
}

const DRAWN: Record<Crop, () => THREE.BufferGeometry> = {
  poppies() {
    // four red petals like a dish, dark in the middle, over the ears of the barley
    const tris: Tri[] = [];
    const y = 0.84;
    for (let i = 0; i < 4; i++) {
      const at = (turn: number, r: number, up: number): [number, number, number] => [Math.cos((i + turn) * (Math.PI / 2)) * r, y + up, Math.sin((i + turn) * (Math.PI / 2)) * r];
      tris.push([i % 2 ? '#e23a26' : '#d42f20', [0, y, 0], at(-0.1, 0.2, 0.1), at(0.6, 0.2, 0.1)], [i % 2 ? '#e8432c' : '#dc3624', [0, y, 0], at(0.5, 0.2, 0.1), at(1.1, 0.2, 0.1)]);
    }
    return drawn([...tris, ['#2a1c1c', [-0.05, y + 0.05, -0.04], [0.05, y + 0.05, -0.04], [0, y + 0.05, 0.06]], ['#7d8a3f', [-0.02, 0, 0], [0.02, 0, 0], [0, y, 0]], ...grain(5)]);
  },
  rapeseed: () => drawn([...blades(4, ['#7f9a3c', '#8ea544'], 0.72, 0.16, 0.05), ...raised(blades(6, ['#f3dc48', '#e8cb30', '#f7e463'], 0.36, 0.26, 0.075), 0.5)]),
  barley: () => drawn(grain(7)),
  turnips: () => drawn(blades(7, ['#7dba62', '#69a854', '#8cc570'], 0.36, 0.36, 0.09)),
  corn: () => stalk('#a8924a', ['#c4aa58', '#a99245', '#d0b868'], '#e0ca84'),
  maize: () => stalk('#6f9440', ['#5f9c3e', '#4f8a37', '#74ab49'], '#d9c274'),
  beans: () => drawn([...blades(8, ['#c9b045', '#a9a840', '#dcc052'], 0.4, 0.42, 0.11), ...blades(4, ['#9aa23e'], 0.5, 0.16, 0.08)]),
  pumpkins: pumpkin,
  lavender: () => drawn(blades(9, ['#a58bdc', '#8a6cc8', '#b7a0e6'], 0.44, 0.3, 0.05)),
  // the young leaves, bright on top of the bush
  tea: () => drawn(raised([...blades(8, ['#7cc052', '#72b64d', '#8ac95a'], 0.2, 0.3, 0.055), ...blades(5, ['#86c658', '#98d264'], 0.27, 0.13, 0.045)], 0.86)),
};
