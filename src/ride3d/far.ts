/**
 * What's across a lake or a valley. From the shore of Silvermere you see most of the world, a few pixels of it at a time, and
 * it takes the graphics card as many steps to draw a house there as one beside the road. So each square of the land also has
 * one mesh with all that stands in it, in one plain material, but for what's too small to tell from that far. Its largest
 * parts come first, so that the farther off it is, the less of it is drawn, as with a single building (farParts.ts).
 */
import * as THREE from 'three/webgpu';
import { plainOf } from './coverings';
import { endFor, LOG, sizeAt, stepFor, STEPS, shapeSize, type Ends } from './farParts';
import { forgetful } from './slim';

/** the squares are this big, and nothing wider than this is put in one (m) */
export const SQUARE_M = 560;
/** from this far off a square is drawn as one, until you're a little nearer again (m) */
export const FAR_M = 800;
export const NEAR_AGAIN_M = 720;
/** parts smaller than this are less than a pixel from there, even at full size (m) */
const LEAST_M = 0.55;
const FIRST = stepFor(LEAST_M);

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

/** Mark something that's only there while you're near it, which it sees to itself. */
export function nearOnly<O extends THREE.Object3D>(o: O) {
  o.userData.nearOnly = true;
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
  if (!m.isMeshLambertMaterial || !m.flatShading || !m.fog || m.side === THREE.BackSide) return false;
  if (m.transparent || m.alphaTest || m.normalMap || m.emissiveMap || m.emissive.getHex() || m.userData.small || m.userData.lively) return false;
  // not those that are only worked out once they're near (late.ts)
  if (isInstancedMesh && (Object.getOwnPropertyDescriptor(some.instanceMatrix, 'array')?.get || (cornersOf(g) / 3) * some.count > MOST)) return false;
  const color = g.getAttribute('color');
  if (m.vertexColors && !(color?.itemSize === 4 && color.array.length)) return false;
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
/** which corner of the whole each of a piece's own has become, and in which run of it that was: they're only shared within one */
let became = new Uint32Array(0);
let when = new Uint32Array(0);
let run = 0;

/** All of them in one, round `middle`; null if there's nothing big enough. */
export function farMesh(pieces: Piece[], middle: THREE.Vector3): THREE.Mesh | null {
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
  const most = Math.max(...pieces.map((p) => p.geometry.getAttribute('position').count));
  if (most > became.length) [became, when] = [new Uint32Array(most), new Uint32Array(most)];
  const room = all.reduce((n, a) => n + a.most, 0);
  const of = new Uint32Array(count);
  const at = new Float32Array(room * 3);
  const colors = new Uint8Array(room * 4);
  const ends = new Uint32Array(STEPS);
  let [n, corners] = [0, 0];
  for (let step = STEPS - 1; step >= FIRST; step--) {
    for (const a of all) {
      const { index, from, colors: own, roots, both, turned, e } = a;
      const to = upTo(a.p, a.scale, step);
      if (to <= a.done) continue;
      run++;
      const corner = (i: number) => {
        const k = index ? index[i] : i;
        if (when[k] === run) return became[k];
        when[k] = run;
        const [x, y, z] = [from[k * 3], from[k * 3 + 1], from[k * 3 + 2]];
        for (let c = 0; c < 3; c++) {
          at[corners * 3 + c] = e[c] * x + e[4 + c] * y + e[8 + c] * z + e[12 + c];
          colors[corners * 4 + c] = Math.min(255, Math.round((own ? own[k * 4 + c] : 255) * roots[c]));
        }
        colors[corners * 4 + 3] = own ? own[k * 4 + 3] : 255;
        return (became[k] = corners++);
      };
      for (let i = a.done; i < to; i += 3) {
        const [x, y, z] = [corner(i), corner(i + (turned ? 2 : 1)), corner(i + (turned ? 1 : 2))];
        of[n] = x;
        of[n + 1] = y;
        of[n + 2] = z;
        n += 3;
        if (!both) continue;
        of[n] = x;
        of[n + 1] = z;
        of[n + 2] = y;
        n += 3;
      }
      a.done = to;
    }
    ends[step] = n;
  }
  ends.fill(n, 0, FIRST);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at.slice(0, corners * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors.slice(0, corners * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(corners > 65_535 ? of : Uint16Array.from(of), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  forgetful(g);
  const mesh = new THREE.Mesh(g, (shared ??= plain()));
  mesh.position.copy(middle);
  mesh.updateMatrixWorld();
  mesh.receiveShadow = true;
  mesh.userData.ends = ends;
  return mesh;
}
let shared: THREE.MeshLambertMaterial | undefined;
