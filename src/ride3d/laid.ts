/**
 * What lies on the land: shapes cut out of the ground as that's drawn (cutout.ts), all those on one piece of it (ground.ts) in
 * one mesh, which is drawn in the same squares as that piece is, from close by and from far off.
 */
import * as THREE from 'three/webgpu';
import type { Levels } from './farParts';
import type { LandPiece, LandPieces } from './ground';
import { forgetful, packed } from './slim';

/** the sizes of the ground's squares, as many times as wide as they are up close, that anything is laid on: the next is 5 km off (ground.ts) */
export const SIZES = [1, 2, 4];
/** drawn in larger squares, from far off, it lies higher by this for each time they're wider: or how near it is to the ground would be too fine to tell there (m) */
export const HIGHER_M = 0.12;

/** a shape as it's put together, of one thing after another */
export class Shape {
  at: number[] = [];
  color: number[] = [];
  facing: number[] = [];
  uv: number[] = [];
  /** what else its material needs to know of each corner: four numbers */
  more: number[] = [];
  of: number[] = [];
  private thing?: object;
  private had = new Map<number, number>();

  /** The corner of a thing known by that number: if it has none yet, `add` puts one in. */
  corner(thing: object, key: number, add: () => void) {
    if (thing !== this.thing) [this.thing, this.had] = [thing, new Map()];
    let n = this.had.get(key);
    if (n === undefined) {
      this.had.set(key, (n = this.at.length / 3));
      add();
    }
    return n;
  }

  put([x, y, z]: number[], c: THREE.Color, [fx, fy, fz]: number[], [u, v]: number[], more?: number[]) {
    const long = Math.hypot(fx, fy, fz);
    this.at.push(x, y, z);
    this.color.push(c.r, c.g, c.b);
    this.facing.push(Math.round((fx / long) * 127), Math.round((fy / long) * 127), Math.round((fz / long) * 127), 0);
    this.uv.push(u, v);
    if (more) this.more.push(more[0], more[1], more[2], more[3]);
  }
}

/** Shapes on the land, for each of its pieces and for each size of squares that's drawn in. */
export class Laid {
  private pieces = new Map<LandPiece, Shape[]>();

  constructor(private land: LandPieces) {}

  /** The one that whatever lies on a square belongs to, where they're `n` times as wide as up close. */
  shape(i: number, j: number, n: number): Shape | undefined {
    const piece = this.land.at(i, j);
    if (!piece) return undefined;
    const shapes = this.pieces.get(piece) ?? piece.levels.map(() => new Shape());
    this.pieces.set(piece, shapes);
    return shapes[piece.levels.findIndex((l) => l.n === n)];
  }

  /** A mesh for each piece of land there's anything on. */
  *meshes(mat: THREE.Material) {
    for (const [piece, shapes] of this.pieces) yield drawnAs(piece, shapes, mat);
  }
}

/** All that lies on a piece of the land: a shape for each of its levels, in one mesh that's drawn as the land is. */
function drawnAs({ levels, ball }: LandPiece, shapes: Shape[], mat: THREE.Material) {
  const corners = shapes.reduce((n, s) => n + s.at.length / 3, 0);
  const all = (k: 'at' | 'color' | 'uv' | 'more', size: number) => {
    const to = new Float32Array(corners * size);
    shapes.reduce((n, s) => (to.set(s[k], n), n + s[k].length), 0);
    return to;
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(all('at', 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(packed(all('color', 3)), 4, true));
  g.setAttribute('facing', new THREE.BufferAttribute(new Int8Array(shapes.flatMap((s) => s.facing)), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(all('uv', 2), 2));
  if (shapes.some((s) => s.more.length)) g.setAttribute('more', new THREE.BufferAttribute(all('more', 4), 4));
  const of = new Uint32Array(shapes.reduce((n, s) => n + s.of.length, 0));
  let [start, first] = [0, 0];
  const own: Levels = levels.map(({ error, from }, k) => {
    const { of: those, at } = shapes[k];
    those.forEach((n, i) => (of[start + i] = n + first));
    const level = { start, count: those.length, error, from };
    [start, first] = [start + those.length, first + at.length / 3];
    return level;
  });
  g.setIndex(new THREE.BufferAttribute(corners > 65_535 ? of : new Uint16Array(of), 1));
  g.boundingSphere = ball.clone();
  g.setDrawRange(own.at(-1)!.start, own.at(-1)!.count);
  forgetful(g);
  const mesh = new THREE.Mesh(g, mat);
  Object.assign(mesh.userData, { levels: own, onLand: true });
  return mesh;
}
