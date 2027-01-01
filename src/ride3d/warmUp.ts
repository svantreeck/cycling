/**
 * The graphics card works out how to draw each kind of thing on the side, which can take it seconds in all, while the page
 * goes on. So it's asked as soon as there's one of a kind, while the rest of the world is still being built, by drawing a
 * stand-in: made of the same material, with a shape that has the same kinds of numbers in it, but only nothing at all. The
 * still scenery has stand-ins of its own (batches.ts).
 */
import * as THREE from 'three/webgpu';
import { Jointed } from './joints';
import { kindOf as numbersOf } from './pulled';
import { drawable, kindOf, type Scenery } from './scenery';

/** A shape with the same kinds of numbers as `g`, all 0. The real ones may be forgotten once the graphics card has them (slim.ts), so they aren't touched. */
function nothingLike(g: THREE.BufferGeometry) {
  const some = (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry;
  const out = some ? Object.assign(new THREE.InstancedBufferGeometry(), { instanceCount: 1 }) : new THREE.BufferGeometry();
  const each = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  for (const [name, a] of Object.entries(g.attributes)) {
    const Kind = numbersOf(a);
    if (a instanceof THREE.InterleavedBufferAttribute) {
      const { data } = a;
      const own = each.get(data) ?? new (data instanceof THREE.InstancedInterleavedBuffer ? THREE.InstancedInterleavedBuffer : THREE.InterleavedBuffer)(new Kind(3 * data.stride), data.stride);
      each.set(data, own);
      out.setAttribute(name, new THREE.InterleavedBufferAttribute(own, a.itemSize, a.offset, a.normalized));
    } else out.setAttribute(name, new THREE.BufferAttribute(new Kind(3 * a.itemSize), a.itemSize, a.normalized));
  }
  return out;
}

function standIn(own: THREE.Mesh) {
  const g = nothingLike(own.geometry);
  const { isInstancedMesh, instanceColor } = own as THREE.InstancedMesh;
  const many = () => Object.assign(new THREE.InstancedMesh(g, own.material, 1), { instanceColor: instanceColor && new THREE.InstancedBufferAttribute(new Float32Array(3), 3) });
  const one = () => (own instanceof Jointed ? new Jointed(g, own.material as THREE.Material, own.joints) : new THREE.Mesh(g, own.material));
  const o = isInstancedMesh ? many() : one();
  o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
  return Object.assign(o, { castShadow: own.castShadow, receiveShadow: own.receiveShadow, renderOrder: own.renderOrder, frustumCulled: false });
}

export class WarmUp {
  /** the kinds there have been, and what is surely one of them: looking closely takes longer */
  private had = new Set<string>();
  private alike = new Set<string>();
  private waiting: THREE.Mesh[] = [];
  /** has there been a picture of any? */
  private begun = false;

  constructor(private scenery: Pick<Scenery, 'expect' | 'expected' | 'introduceNext'>) {}

  /** Is there any kind of thing in here that there wasn't before? */
  add(top: THREE.Object3D, moving = false) {
    const moves = moving || !!top.userData.moves;
    const own = top as THREE.Mesh;
    if (own.isMesh && !Array.isArray(own.material)) this.see(own as THREE.InstancedMesh, !moves && drawable(own));
    for (const c of top.children) this.add(c, moves);
  }

  private see(own: THREE.InstancedMesh, still: boolean) {
    const like = [(own.material as THREE.Material).id, own.castShadow, own.receiveShadow, !!own.isInstancedMesh, !!own.instanceColor, still, !!own.userData.levels, !!own.userData.ends, ...Object.entries(own.geometry.attributes).map(([name, a]) => `${name}${a.itemSize}`)].join();
    if (this.alike.has(like)) return;
    this.alike.add(like);
    if (still) return this.scenery.expect(own);
    const kind = kindOf(own, true);
    if (this.had.has(kind)) return;
    this.had.add(kind);
    this.waiting.push(own);
  }

  /**
   * Stand-ins for the next few that are waiting, once there are enough to be worth a picture, or for the `last`. The scenery
   * has its own in the next one too. The first picture always has the same in it, however many there are in the others: most
   * shaders are told what those are, and it's in them in the order it first came up (texts.ts).
   */
  next(some: number, last: boolean): THREE.Mesh[] | undefined {
    const { scenery, waiting } = this;
    const n = waiting.length + scenery.expected;
    const now = this.begun ? some : 1;
    if (!n || (n < now && !last)) return;
    this.begun = true;
    scenery.introduceNext(now);
    return waiting.splice(0, now).map(standIn);
  }
}
