/**
 * The parts of a rider that move, and shapes that go with them. Each corner of such a shape goes with one part, or with two
 * by shares, as the skin round a knee does. So all that's plainly painted is a single shape, however many parts it's on, and
 * is drawn at once: in the picture, and in each of the rider's shadows.
 */
import * as THREE from 'three/webgpu';
import { byItself, extend } from './shaders';
import { indexed, merged, plain } from './riderParts';
import { flat, packed } from './slim';
import { attribute, int, normalLocal, positionGeometry, transformNormalToView, uniformArray, vec4, type Val } from './tsl';

/** a rider has no more than this many */
const MOST = 16;

/** where each part has gone, for the thing that's drawn */
const moves: Val = uniformArray(
  Array.from({ length: MOST }, () => new THREE.Matrix4()),
  'mat4',
).onObjectUpdate(({ object }: { object: THREE.Object3D }, self: { array: THREE.Matrix4[] }) => {
  // its stand-in, with nothing to draw, has none (warmUp.ts)
  if (object instanceof Jointed) self.array = object.joints.matrices;
});
const joint: Val = attribute('joint', 'vec4');
/** and so where a corner has, or the way it faces: by the two parts that it goes with, and the share of the second */
const moved = (of: Val): Val => {
  const [one, two] = [joint.x, joint.y].map((i) => moves.element(int(i.mul(255).add(0.5))).mul(of).xyz);
  return one.mul(joint.z.oneMinus()).add(two.mul(joint.z));
};
const placed = byItself(moved(vec4(positionGeometry, 1)));
const facing = transformNormalToView(moved(vec4(normalLocal, 0)));

/** Which parts a corner goes with, by their numbers, and the share of the second, 0…1. */
export type Goes = readonly [one: number, two: number, share: number];

/** Say for each corner of a shape which parts it goes with. */
export function jointed(g: THREE.BufferGeometry, goes: (p: THREE.Vector3) => Goes) {
  const at = g.getAttribute('position');
  const out = new Uint8Array(at.count * 4);
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    const [one, two, share] = goes(p.fromBufferAttribute(at, i));
    out.set([one, two, Math.round(share * 255)], i * 4);
  }
  return g.setAttribute('joint', new THREE.BufferAttribute(out, 4, true));
}

/** The same four small numbers for every corner. */
function alike(count: number, four: Uint8Array) {
  const out = new Uint32Array(count).fill(new Uint32Array(four.buffer)[0]);
  return new THREE.BufferAttribute(new Uint8Array(out.buffer), 4, true);
}

/** Can it go into the one shape? */
const fits = (o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> => {
  const { isMesh, material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  return !!isMesh && plain(material) && !o.children.length;
};

/** What's between a node and one that it hangs from, from there on down to the node itself. */
function pathTo(node: THREE.Object3D, from: THREE.Object3D) {
  const path: THREE.Object3D[] = [];
  for (let o = node; o !== from; o = o.parent!) path.unshift(o);
  return path;
}
/** What that does to a place on the node. */
function along(path: THREE.Object3D[], m = new THREE.Matrix4()) {
  m.identity();
  for (const o of path) {
    o.updateMatrix();
    m.multiply(o.matrix);
  }
  return m;
}

/** Take out groups with nothing in them: three.js looks through all there is, for every picture. */
function prune(o: THREE.Object3D) {
  for (const c of [...o.children]) prune(c);
  if (o instanceof THREE.Group && !o.children.length) o.removeFromParent();
}

/** A part that moves: `node` says where it is. */
interface Part {
  node: THREE.Object3D;
  /** from the root: once its shape has gone into the one of them all, it may no longer hang there */
  path: THREE.Object3D[];
  /** where it was when shapes were built for it */
  built: THREE.Matrix4;
  hidden?: boolean;
}

export class Joints {
  /** the first is what keeps still */
  private parts: Part[] = [];
  private all = Array.from({ length: MOST }, () => new THREE.Matrix4());
  private late = true;

  constructor(private root: THREE.Object3D) {
    this.add(root);
  }

  /** Another part: all that's on `node`, which somewhere hangs from the root. Shapes are built with it where it is now. */
  add(node: THREE.Object3D) {
    if (this.parts.length === MOST) throw new Error(`A rider has no more than ${MOST} parts`);
    const path = pathTo(node, this.root);
    return this.parts.push({ node, path, built: along(path) }) - 1;
  }

  /** Some of the parts have moved. */
  move() {
    this.late = true;
  }

  /** Leave some of the parts out from now on. */
  hide(...nodes: THREE.Object3D[]) {
    for (const p of this.parts) p.hidden ||= nodes.includes(p.node);
    this.late = true;
  }

  /** what each part does to a shape: from where it was built to where it is */
  get matrices() {
    if (this.late)
      this.parts.forEach(({ path, built, hidden }, i) => {
        // with all its corners in one place there's nothing to see of it
        if (hidden) this.all[i].makeScale(0, 0, 0);
        else along(path, this.all[i]).multiply(undo.copy(built).invert());
      });
    this.late = false;
    return this.all;
  }

  /**
   * Make one shape of all that's plain, for each way in which it may shine by itself or let through what's behind it: the
   * colors are its corners'. Do it once the materials have their last colors.
   */
  fuse(reach: THREE.Sphere) {
    const kinds = new Map<string, { mat: THREE.MeshLambertMaterial; shapes: THREE.BufferGeometry[] }>();
    const old = new Set<THREE.Material>();
    const found: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[] = [];
    this.root.traverse((o) => fits(o) && found.push(o));
    for (const o of found) {
      const { emissive, color, flatShading, transparent, opacity } = o.material;
      const key = `${emissive.getHexString()} ${transparent} ${opacity}`;
      const one = kinds.get(key) ?? { mat: bending(new THREE.MeshLambertMaterial({ emissive, transparent, opacity, vertexColors: true })), shapes: [] };
      kinds.set(key, one);
      one.shapes.push(this.piece(o, flatShading, color));
      old.add(o.material);
      o.removeFromParent();
      o.geometry.dispose();
    }
    for (const { mat, shapes } of kinds.values()) {
      const mesh = new Jointed(merged(shapes), mat, this);
      mesh.geometry.boundingSphere = reach;
      this.root.add(mesh);
    }
    for (const m of old) m.dispose();
    for (const o of [...this.root.children]) prune(o);
  }

  /** A shape on one of the parts, as one from the root. */
  private piece(o: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>, faceted: boolean, { r, g, b }: THREE.Color) {
    const from = o.geometry;
    const out = new THREE.BufferGeometry().setAttribute('position', from.getAttribute('position'));
    // flat faces have normals of their own, so that they can go with the smooth ones
    if (faceted) out.computeVertexNormals();
    else out.setAttribute('normal', from.getAttribute('normal')).setIndex(from.index);
    let on: THREE.Object3D = o;
    const part = () => this.parts.findIndex((p) => p.node === on);
    while (part() < 0) on = on.parent!;
    const i = part();
    const to = along(pathTo(o, on)).premultiply(this.parts[i].built);
    if (!to.equals(still)) out.applyMatrix4(to);
    const { count } = out.getAttribute('position');
    out.setAttribute('joint', from.getAttribute('joint') ?? alike(count, Uint8Array.of(i, i, 0, 0)));
    const own = o.material.vertexColors && from.getAttribute('color').array;
    out.setAttribute('color', own ? new THREE.BufferAttribute(packed(own.map((c, k) => c * [r, g, b][k % 3])), 4, true) : alike(count, packed([r, g, b])));
    return indexed(out);
  }
}
const undo = new THREE.Matrix4();
const still = new THREE.Matrix4();

/** Something that goes with the parts of a rider: its material is `bending`, and it hangs from their root. */
export class Jointed extends THREE.Mesh<THREE.BufferGeometry> {
  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly joints: Joints,
  ) {
    super(geometry, material);
  }

  /** where a corner is now, as three.js asks for it */
  override getVertexPosition(i: number, to: THREE.Vector3) {
    const { position, joint } = this.geometry.attributes;
    const [one, two] = [joint.getX(i), joint.getY(i)].map((x) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(this.joints.matrices[Math.round(x * 255)]));
    return to.lerpVectors(one, two, joint.getZ(i));
  }
}

/** Have a material go with the parts that the corners of its shapes say. */
export const bending = <M extends THREE.Material>(mat: M): M => extend(mat, 'joints', flat(mat) ? { placed } : { placed, facing });
