/**
 * What's across a lake or a valley. From the shore of Silvermere you see most of the world, a few pixels of it at a time, and
 * it takes the graphics card as many steps to draw a house there as one beside the road. So each square of the land also has
 * one mesh with all that stands in it, in one plain material, but for what's too small to tell from that far. Its largest
 * parts come first, so that the farther off it is, the less of it is drawn, as with a single building (farParts.ts). And
 * corners that are nearer to each other than you could see are one, which leaves a third of them, and half of the triangles.
 */
import * as THREE from 'three/webgpu';
import { plainOf } from './coverings';
import { endFor, LOG, sizeAt, stepFor, STEPS, shapeSize, type Ends } from './farParts';
import { forgetful, measure } from './slim';
import { isThere } from './unread';

/** the squares are this big, and nothing wider than this is put in one (m) */
export const SQUARE_M = 560;
/** from this far off a square is drawn as one, until you're a little nearer again (m) */
export const FAR_M = 800;
export const NEAR_AGAIN_M = 720;
/** parts smaller than this are less than a pixel from there, even at full size (m) */
const LEAST_M = 0.55;
const FIRST = stepFor(LEAST_M);
/** corners about this near to each other are one there (m): half a pixel */
const SNAP_M = 0.4;

/** Something to go into one: where it is, and its own color if it's one of many. */
export interface Piece {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshLambertMaterial;
  at: THREE.Matrix4;
  tint?: THREE.Color;
  ends?: Ends;
}
type Many = Pick<THREE.InstancedMesh, 'instanceMatrix' | 'instanceColor' | 'count'>;

/** A thing as that, or each of many. `some`: only those of them. */
export function piecesOf(own: THREE.Mesh, some?: Many): Piece[] {
  const { geometry, matrixWorld, userData, isInstancedMesh } = own as THREE.InstancedMesh;
  const material = own.material as THREE.MeshLambertMaterial;
  if (!isInstancedMesh) return [{ geometry, material, at: matrixWorld, ends: userData.ends as Ends | undefined }];
  const { instanceMatrix, instanceColor, count } = some ?? (own as THREE.InstancedMesh);
  return Array.from({ length: count }, (_, i) => ({
    geometry,
    material,
    at: new THREE.Matrix4().fromArray(instanceMatrix.array, i * 16).premultiply(matrixWorld),
    tint: instanceColor ? new THREE.Color().fromArray(instanceColor.array, i * 3) : undefined,
  }));
}

/** When something's there: only seen from less than `within` off (x, z), and no nearer than `from` (m). */
export interface Near {
  x: number;
  z: number;
  within: number;
  from?: number;
}
export function isNear({ x, z, within, from = 0 }: Near, at: { x: number; z: number }) {
  const [dx, dz] = [at.x - x, at.z - z];
  const away = dx * dx + dz * dz;
  return away < within * within && away >= from * from;
}

/** Have something that keeps still be there only while you're near it, with all that's in it: scenery.ts sees to that. */
export function nearOnly<O extends THREE.Object3D>(o: O, near: Near) {
  o.userData.near = near;
  return o;
}

/** the material for all of them */
const plain = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const usual = new THREE.MeshLambertMaterial().customProgramCacheKey();

/** no more triangles than this of many of the same, once they're each drawn on their own */
const MOST = 20_000;

/** Can it be drawn in one plain material with others, from far off? */
export function mergeable(own: THREE.InstancedMesh, some: Many = own) {
  const { geometry: g, isInstancedMesh } = own;
  const m = own.material as THREE.MeshLambertMaterial;
  // the ground, and what's cut out of it, goes by squares of its own
  if (own.userData.levels || !m.isMeshLambertMaterial || !m.flatShading || !m.fog || m.side === THREE.BackSide) return false;
  if (m.transparent || m.alphaTest || m.normalMap || m.emissiveMap || m.emissive.getHex() || m.userData.small || m.userData.lively) return false;
  // not those that are only worked out once they're near (late.ts)
  if (isInstancedMesh && (Object.getOwnPropertyDescriptor(some.instanceMatrix, 'array')?.get || (cornersOf(g) / 3) * some.count > MOST)) return false;
  const color = g.getAttribute('color');
  if (m.vertexColors && !(color?.itemSize === 4 && isThere(color))) return false;
  return plainOf(m) !== null && (m.customProgramCacheKey() === usual || !!m.map);
}

const cornersOf = (g: THREE.BufferGeometry) => g.index?.count ?? g.getAttribute('position').count;

/** How much of a piece is as big as the step says (farParts.ts), in corners. */
function upTo({ geometry, ends }: Piece, scale: number, step: number) {
  const all = cornersOf(geometry);
  if (!ends) return step <= Math.min(STEPS - 1, stepFor(shapeSize(geometry) * scale)) ? all : 0;
  return endFor(ends, sizeAt(step - Math.floor(Math.log(scale) / LOG))) ?? all;
}

const WHITE = new THREE.Color(1, 1, 1);

const grown = <T extends Uint32Array | Int32Array | Float32Array>(a: T, room: number): T => (a.length < room ? new (a.constructor as new (n: number) => T)(room) : a);

/**
 * The corners of a square, as they're put together. The first one in a spot stays where it is, and all that come after are
 * moved there: the largest parts come first, so walls and roofs keep their shape, and details give way or are gone.
 * It's kept from one square to the next, as it takes a lot of room.
 */
export class Corners {
  at = new Float32Array(0);
  /** four bytes each (slim.ts), as one number */
  colors = new Int32Array(0);
  /** the first corner in the same spot, and the next one there, which has another color: 0 if there's none */
  first = new Uint32Array(0);
  private next = new Uint32Array(0);
  /** by spot, the first corner there, counting from 1 */
  private table = new Uint32Array(0);
  private spots = 1;
  count = 0;
  /** which corners the triangles have */
  of = new Uint32Array(0);
  /** which corner each of a piece's own has become, and in which run of it that was: they're only shared within one */
  became = new Uint32Array(0);
  when = new Uint32Array(0);
  run = 0;

  /** Begin a square with no more than so many corners, triangles with so many, and so many in one piece. */
  begin(room: number, triangles: number, piece: number) {
    this.at = grown(this.at, room * 3);
    this.colors = grown(this.colors, room);
    this.first = grown(this.first, room);
    this.next = grown(this.next, room);
    this.of = grown(this.of, triangles);
    if (this.when.length < piece) [this.became, this.when, this.run] = [new Uint32Array(piece), new Uint32Array(piece), 0];
    this.spots = 2 ** Math.ceil(Math.log2(room * 1.5));
    this.table = grown(this.table, this.spots);
    this.table.fill(0, 0, this.spots);
    this.count = 0;
  }

  /** The corner for something there of that color: one there is already, or a new one. */
  put(ownX: number, ownY: number, ownZ: number, color: number) {
    const { at, colors, first, next, table } = this;
    // as they're kept, or those at the edge of a spot might not be found again
    const x = Math.fround(ownX);
    const y = Math.fround(ownY);
    const z = Math.fround(ownZ);
    const i = Math.round(x / SNAP_M);
    const j = Math.round(y / SNAP_M);
    const k = Math.round(z / SNAP_M);
    let spot = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b) ^ Math.imul(k, 0xc2b2ae35);
    spot = (spot ^ (spot >>> 15)) & (this.spots - 1);
    let c = table[spot] - 1;
    while (c >= 0 && !(Math.round(at[c * 3] / SNAP_M) === i && Math.round(at[c * 3 + 1] / SNAP_M) === j && Math.round(at[c * 3 + 2] / SNAP_M) === k)) {
      spot = (spot + 1) & (this.spots - 1);
      c = table[spot] - 1;
    }
    const made = this.count;
    if (c < 0) {
      table[spot] = made + 1;
      at[made * 3] = x;
      at[made * 3 + 1] = y;
      at[made * 3 + 2] = z;
      first[made] = made;
    } else {
      while (colors[c] !== color && next[c]) c = next[c];
      if (colors[c] === color) return c;
      next[c] = made;
      const f = (first[made] = first[c]);
      at[made * 3] = at[f * 3];
      at[made * 3 + 1] = at[f * 3 + 1];
      at[made * 3 + 2] = at[f * 3 + 2];
    }
    colors[made] = color;
    next[made] = 0;
    return this.count++;
  }
}

/** Many of them in one: their shape, which lies round `middle`, and where each size of its parts ends. */
interface Far {
  g: THREE.BufferGeometry;
  middle: THREE.Vector3;
  ends: Ends;
}

/** All of them in one, round `middle`; null if there's nothing big enough. */
export function farShape(pieces: Piece[], middle: THREE.Vector3, corners = new Corners()): Far | null {
  const all = pieces.map((p) => {
    const { at, geometry: g, material: m, tint } = p;
    const scale = at.getMaxScaleOnAxis();
    const color = plainOf(m)!.clone().multiply(tint ?? WHITE);
    return {
      p,
      scale,
      index: g.index?.array,
      from: g.getAttribute('position').array,
      colors: m.vertexColors ? g.getAttribute('color').array : undefined,
      // as square roots (slim.ts), so these multiply too; what they'd have to be divided by stays the same
      roots: [color.r, color.g, color.b].map((x) => Math.sqrt(x)),
      both: m.side === THREE.DoubleSide,
      turned: at.determinant() < 0,
      e: new THREE.Matrix4().makeTranslation(middle.clone().negate()).multiply(at).elements,
      most: upTo(p, scale, FIRST),
      done: 0,
    };
  });
  // three for each triangle, or six if it's seen from both sides: only the front of all this is drawn
  const count = all.reduce((n, a) => n + a.most * (a.both ? 2 : 1), 0);
  if (!count) return null;
  corners.begin(all.reduce((n, a) => n + a.most, 0), count, Math.max(...pieces.map((p) => p.geometry.getAttribute('position').count)));
  const ends = new Uint32Array(STEPS);
  let n = 0;
  for (let step = STEPS - 1; step >= FIRST; step--) {
    for (const a of all) {
      const to = upTo(a.p, a.scale, step);
      if (to <= a.done) continue;
      n = addRun(corners, a, to, n);
      a.done = to;
    }
    ends[step] = n;
  }
  if (!n) return null;
  ends.fill(n, 0, FIRST);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(corners.at.slice(0, corners.count * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(corners.colors.slice(0, corners.count).buffer), 4, true));
  const of = corners.of.subarray(0, n);
  g.setIndex(new THREE.BufferAttribute(corners.count > 65_535 ? of.slice() : new Uint16Array(of), 1));
  return { g, middle, ends };
}
let shared: THREE.MeshLambertMaterial | undefined;
export function farMesh({ g, middle, ends }: Far) {
  measure(g);
  forgetful(g);
  const mesh = new THREE.Mesh(g, (shared ??= plain()));
  mesh.position.copy(middle);
  mesh.updateMatrixWorld();
  mesh.receiveShadow = true;
  mesh.userData.ends = ends;
  return mesh;
}

interface Run {
  index?: ArrayLike<number>;
  from: ArrayLike<number>;
  colors?: ArrayLike<number>;
  roots: number[];
  both: boolean;
  turned: boolean;
  e: ArrayLike<number>;
  done: number;
}
/** One more part of a piece, up to its corner `to`: how many corners the triangles have by then, of `n` before. */
function addRun(corners: Corners, { index, from, colors, roots, both, turned, e, done }: Run, to: number, n: number) {
  const { of, first, became, when } = corners;
  const run = ++corners.run;
  const corner = (i: number) => {
    const k = index ? index[i] : i;
    if (when[k] === run) return became[k];
    when[k] = run;
    const x = from[k * 3];
    const y = from[k * 3 + 1];
    const z = from[k * 3 + 2];
    let color = (colors ? colors[k * 4 + 3] : 255) << 24;
    for (let c = 0; c < 3; c++) color |= Math.min(255, Math.round((colors ? colors[k * 4 + c] : 255) * roots[c])) << (c * 8);
    return (became[k] = corners.put(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], color));
  };
  for (let i = done; i < to; i += 3) {
    const a = corner(i);
    const b = corner(i + (turned ? 2 : 1));
    const c = corner(i + (turned ? 1 : 2));
    // nothing is left of it once two of its corners are one
    if (first[a] === first[b] || first[b] === first[c] || first[c] === first[a]) continue;
    of[n++] = a;
    of[n++] = b;
    of[n++] = c;
    if (!both) continue;
    of[n++] = a;
    of[n++] = c;
    of[n++] = b;
  }
  return n;
}
