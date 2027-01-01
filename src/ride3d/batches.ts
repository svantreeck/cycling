/**
 * The still scenery is thousands of things, but of a few hundred materials. So it's sorted: a batch is all that's drawn the
 * same way, and only the numbers that say what of the lists (heap.ts) to draw differ from one thing to the next. three.js is
 * shown a single stand-in for each batch. What it does to draw that is kept, and played for all the others.
 */
import * as THREE from 'three/webgpu';
import type { Heap, Shape, Told } from './heap';
import { layoutOf, placesOnly, type Layout, type Pull } from './pulled';
import type { Views } from './views';

/** All that's drawn the same way. */
export interface Batch {
  readonly id: number;
  /** those that share a shader have the same */
  readonly kind: number;
  /** what three.js is shown for it: a single triangle, without any size */
  readonly mesh: THREE.Mesh;
  /** what's been noted of how three.js draws it, for each kind of picture it's been in */
  readonly tapes: Tape[];
}

/** All that makes a thing's shader, or the way it's drawn, differ from another's. */
export function looksOf(mat: THREE.Material) {
  const looks = Object.entries(mat).flatMap(([k, v]) => {
    if (['uuid', 'id', 'name', 'version', '_listeners'].includes(k)) return [];
    if (typeof v === 'boolean' || typeof v === 'string') return `${k} ${v}`;
    // whether there's any, but for the few that say how
    if (typeof v === 'number') return `${k} ${/side|blend|depthFunc|stencil|polygon/i.test(k) ? v : v > 0}`;
    if (v?.isTexture) return `${k} ${v.colorSpace} ${v.type} ${v.format} ${v.isDataTexture} ${v.isCanvasTexture}`;
    return v?.isNode ? `${k} ${v.uuid}` : [];
  });
  return [mat.type, mat.customProgramCacheKey(), ...looks.sort()].join();
}

const nothing = new THREE.BufferAttribute(new Uint16Array(3), 1);
const SIZES = { numbers: Float32Array, small: Uint8Array, signed: Int8Array };
const standIns = new Map<string, THREE.BufferGeometry>();
/** A shape that has as much to say as those of this layout, but is nothing. */
function standIn(layout: Layout, tinted: boolean) {
  // three.js tells shaders apart by what a shape has
  const mark = `pulled ${layout.key}${tinted ? ' tinted' : ''}`;
  const had = standIns.get(mark);
  if (had) return had;
  const g = new THREE.BufferGeometry().setIndex(nothing);
  for (const { name, how, size } of layout.said) g.setAttribute(name, new THREE.BufferAttribute(new SIZES[how](3 * size), size, how !== 'numbers'));
  g.setAttribute(mark, new THREE.BufferAttribute(new Float32Array(3), 1));
  g.boundingSphere = new THREE.Sphere();
  standIns.set(mark, g);
  return g;
}

const SIDES = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide];
/** which sides the sun sees of something that's shown from this one, as three.js has it */
const SHADED = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/** The batches there are. */
export class Batches {
  readonly all: Batch[] = [];
  private byKey = new Map<string, Batch>();
  private kinds = new Map<string, number>();
  /** what's drawn before anything else, or stands in the way (hidden.ts): only how far off it is, and a bit further than that */
  private bare = SIDES.map((side) => new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));
  /** what's to be done once a picture is let go of. Some are there for all worlds to come, and would keep this one through that */
  private told: [THREE.Texture, () => void][] = [];
  /** what's in the sun's way: by which side the sun is stopped */
  private casters = SIDES.map((shadowSide) => new THREE.MeshBasicMaterial({ fog: false, shadowSide }));

  private make(mat: THREE.Material, layout: Layout, { receives = false, casts = false, tinted = false, turned = false } = {}): Batch {
    const how = `${layout.key} ${receives} ${casts} ${tinted} ${turned}`;
    const key = `${mat.uuid} ${how}`;
    const had = this.byKey.get(key);
    if (had) return had;
    const mesh = new THREE.Mesh(standIn(layout, tinted), mat);
    // three.js draws what's been turned inside out the other way round
    if (turned) mesh.matrixWorld.makeScale(-1, 1, 1);
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = mesh.frustumCulled = false;
    Object.assign(mesh, { receiveShadow: receives, castShadow: casts, static: true });
    mesh.userData.pull = { layout, tinted } satisfies Pull;
    const looks = `${looksOf(mat)} ${how}`;
    const kind = this.kinds.get(looks) ?? this.kinds.size;
    this.kinds.set(looks, kind);
    const batch: Batch = { id: this.all.length, kind, mesh, tapes: [] };
    // a picture on it that's let go of, as signs far behind you are (signs.ts), would still be there for as long as it's on a tape
    const forget = () => batch.tapes.forEach((t) => t.clear());
    for (const v of Object.values(mat) as (THREE.Texture | null)[]) {
      if (!v?.isTexture) continue;
      v.addEventListener('dispose', forget);
      this.told.push([v, forget]);
    }
    this.byKey.set(key, batch);
    this.all.push(batch);
    return batch;
  }

  /** The one a thing is in when it's seen, */
  seen(own: THREE.Mesh) {
    return this.make(own.material as THREE.Material, layoutOf(own.geometry), { receives: own.receiveShadow, tinted: !!(own as THREE.InstancedMesh).instanceColor, turned: turned(own) });
  }
  /** when only how far off it is matters, */
  far(own: THREE.Mesh) {
    const { side } = own.material as THREE.Material;
    return this.make(this.bare[SIDES.indexOf(side as 0)], placesOnly(layoutOf(own.geometry)), { turned: turned(own) });
  }
  /** and when it casts a shadow. */
  casting(own: THREE.Mesh) {
    const mat = own.material as THREE.Material & { positionNode?: unknown; castShadowPositionNode?: unknown; castShadowNode?: unknown; maskNode?: unknown; maskShadowNode?: unknown };
    const layout = layoutOf(own.geometry);
    // three.js looks at these for shadows too
    const special = mat.positionNode || mat.castShadowPositionNode || mat.castShadowNode || mat.maskNode || mat.maskShadowNode || mat.transparent || mat.alphaTest || mat.alphaHash;
    if (special) return this.make(mat, layout, { casts: true, tinted: !!(own as THREE.InstancedMesh).instanceColor, turned: turned(own) });
    return this.make(this.casters[SIDES.indexOf((mat.shadowSide ?? SHADED[mat.side]) as 0)], placesOnly(layout), { casts: true, turned: turned(own) });
  }

  /** What things are made of, but for what only says how far off they are. */
  get materials() {
    const all = new Set(this.all.map((b) => b.mesh.material as THREE.Material));
    for (const m of [...this.bare, ...this.casters]) all.delete(m);
    return all;
  }

  dispose() {
    for (const m of [...this.bare, ...this.casters]) m.dispose();
    for (const [map, forget] of this.told.splice(0)) map.removeEventListener('dispose', forget);
  }
}
const turned = ({ matrixWorld }: THREE.Mesh) => matrixWorld.determinant() < 0;

/** Those of a batch whose shapes are in the same lists. */
export interface Slot {
  readonly batch: Batch;
  readonly at: Pick<Shape, 'corners' | 'triangles' | 'wide'>;
  /** those with less to change in between come one after another */
  readonly rank: number;
  /** for whoever is putting things in order: how many there are, and where the next goes */
  n: number;
  to: number;
}
export class Slots {
  private all = new Map<number, Slot>();
  /** The one for a thing that's drawn as `batch`, of this shape. */
  of(batch: Batch, { corners, triangles, wide }: Shape): Slot {
    const rank = (((batch.kind * 4096 + batch.id) * 64 + corners.n) * 64 + triangles.n) * 2 + +wide;
    let s = this.all.get(rank);
    if (!s) this.all.set(rank, (s = { batch, at: { corners, triangles, wide }, rank, n: 0, to: 0 }));
    return s;
  }
}

/** A thing to draw: as what, how many corners of its triangles, how many times, from which corner on, what to add to their numbers, and where the first of them stands. It's never changed, only replaced. */
export interface Draw {
  readonly slot: Slot;
  readonly count: number;
  readonly times: number;
  readonly first: number;
  readonly base: number;
  readonly from: number;
}
/** so many numbers */
const EACH = 5;

/** All that's drawn for one picture, in the order it is. */
export class Runs {
  /** to be filled for each picture: what comes before everything else, most of it, and what comes last */
  readonly parts: [first: Draw[], most: Draw[], last: Draw[]] = [[], [], []];
  readonly slots: Slot[] = [];
  /** where the numbers of each of those end */
  readonly ends: number[] = [];
  numbers = new Uint32Array(EACH << 9);
  /** the batches there's something of */
  readonly batches: Batch[] = [];
  /** batches that three.js is to be shown with this picture, for when there's something of them to draw */
  readonly coming: Batch[] = [];
  /** what it was put together from, with a gap after each part */
  private was: (Draw | undefined)[] = [];

  /** Put `parts` together, sorted by what they're drawn with. */
  lay() {
    if (!this.changed()) return;
    const { parts, slots, ends, batches } = this;
    slots.length = ends.length = batches.length = 0;
    const need = parts.reduce((n, all) => n + all.length, 0) * EACH;
    if (this.numbers.length < need) this.numbers = new Uint32Array(2 ** Math.ceil(Math.log2(need)));
    const { numbers } = this;
    let to = 0;
    for (const all of parts) {
      const own: Slot[] = [];
      for (const { slot } of all) if (!slot.n++) own.push(slot);
      own.sort((a, b) => a.rank - b.rank);
      for (const s of own) {
        s.to = to;
        to += s.n * EACH;
        s.n = 0;
        slots.push(s);
        ends.push(to);
        if (batches.at(-1) !== s.batch) batches.push(s.batch);
      }
      for (const { slot, count, times, first, base, from } of all) {
        const at = slot.to;
        numbers[at] = count;
        numbers[at + 1] = times;
        numbers[at + 2] = first;
        numbers[at + 3] = base;
        numbers[at + 4] = from;
        slot.to = at + EACH;
      }
    }
  }

  private changed() {
    const { parts, was } = this;
    let [n, same] = [0, true];
    for (const all of parts)
      for (let i = 0; i <= all.length; i++, n++)
        if (was[n] !== all[i]) {
          was[n] = all[i];
          same = false;
        }
    if (was.length !== n) same = false;
    was.length = n;
    return !same;
  }
}

/** What three.js sets before it draws something. */
interface Setting {
  pipeline: GPURenderPipeline;
  groups: GPUBindGroup[];
  /** which of the groups are the lists, and what three.js was told of them */
  lists: number;
  told: Told;
}

/** What three.js does to draw a batch's stand-in: it takes this for what records its calls. */
export class Tape {
  /** -1: it's to be made anew, as something was missing or has changed since */
  version = -1;
  /** what something that shows both its sides, one after the other, takes twice */
  readonly settings: Setting[] = [];
  private pipeline!: GPURenderPipeline;
  private groups: GPUBindGroup[] = [];

  /** `told`: what's known of a bind group, if it's for the lists */
  constructor(private told: (g: GPUBindGroup) => Told | undefined) {}

  /** It's to be made anew, before anything is drawn with it again. */
  clear() {
    this.version = -1;
    this.settings.length = this.groups.length = 0;
  }
  setPipeline(p: GPURenderPipeline) {
    this.pipeline = p;
  }
  setBindGroup(i: number, g: GPUBindGroup) {
    this.groups[i] = g;
  }
  setIndexBuffer() {}
  setVertexBuffer() {
    throw new Error('it was to look its corners up');
  }
  drawIndexed() {
    const lists = this.groups.findIndex((g) => this.told(g));
    this.settings.push({ pipeline: this.pipeline, groups: [...this.groups], lists, told: this.told(this.groups[lists])! });
  }
  finish() {
    return this;
  }
}

/** Draw all that, now. `tapes`: by batch. */
export function play(on: GPURenderPassEncoder, { slots, ends, numbers: n }: Runs, tapes: readonly (Tape | undefined)[], heap: Heap, views: Pick<Views, 'group'>) {
  let pipeline: GPURenderPipeline | undefined;
  let triangles: object | undefined;
  let wide = false;
  const set: GPUBindGroup[] = [];
  for (let s = 0, from = 0; s < slots.length; s++) {
    const { batch, at } = slots[s];
    const to = ends[s];
    const tape = tapes[batch.id];
    if (tape) for (const x of tape.settings) {
      if (x.pipeline !== pipeline) on.setPipeline((pipeline = x.pipeline));
      for (let i = 0; i < x.groups.length; i++) {
        const g = i === x.lists ? heap.group(x.told, at.corners) : x.groups[i];
        if (set[i] !== g) on.setBindGroup(i, views.group((set[i] = g)));
      }
      if (triangles !== at.triangles || wide !== at.wide) {
        [triangles, wide] = [at.triangles, at.wide];
        on.setIndexBuffer(at.triangles.buffer, wide ? 'uint32' : 'uint16');
      }
      for (let k = from; k < to; k += EACH) on.drawIndexed(n[k], n[k + 1], n[k + 2], n[k + 3], n[k + 4]);
    }
    from = to;
  }
}

/** What there is for a kind of picture that three.js tells apart from others. */
export interface Kind<T> {
  /** by batch */
  readonly tapes: (Tape | undefined)[];
  /** what's to be worked out anew for each picture of the kind (renderer.ts) */
  common?: T;
}

/** What three.js finds in a scene in place of all that: it draws nothing of its own (renderer.ts). */
export class Still extends THREE.BundleGroup {
  /** what each camera is to see */
  readonly runs = new Map<THREE.Camera, Runs>();
  private kinds = new Map<object, Kind<unknown>>();

  constructor(readonly heap: () => Heap | undefined) {
    super();
    // it's all in its place already
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
  }

  /** What this camera is to see, to be put together. */
  for(camera: THREE.Camera) {
    let r = this.runs.get(camera);
    if (!r) this.runs.set(camera, (r = new Runs()));
    return r;
  }

  /** What there is for the kind of picture that three.js knows by that. */
  kindOf<T>(context: object) {
    let k = this.kinds.get(context);
    if (!k) this.kinds.set(context, (k = { tapes: [] }));
    return k as Kind<T>;
  }

  /** Show three.js all of it again: something has changed about how it's drawn. */
  again() {
    for (const k of this.kinds.values()) {
      for (const t of k.tapes) t?.clear();
      k.common = undefined;
    }
  }
}
