/**
 * Shaders that look up for themselves what there is to say about a corner, and where the thing it's part of stands. For the
 * still scenery both are in long lists on the graphics card (heap.ts), so that all that's made of one material can be drawn
 * one after another with nothing to set in between. Handed over the usual way, Safari would first have the graphics card go
 * through the corners of each thing it hasn't seen before, and through all of them again whenever there are new ones.
 */
import * as THREE from 'three/webgpu';
import { cameraPosition, cameraViewMatrix, cross, dot, instanceIndex, mat3, mat4, modelNormalMatrix, modelWorldMatrix, positionLocal, sharedUniformGroup, sign, storage, uint, uintBitsToFloat, unpackSnorm4x8, unpackUnorm4x8, varying, vec2, vec3, vec4, vertexIndex, type Val } from './tsl';

type Builder = THREE.NodeBuilder & { shaderStage: string; object: THREE.Object3D; context: Record<string, unknown>; increaseUsage(n: unknown): number };

/** something that's said about each corner: as so many numbers, or as four small ones in a single word, from 0 to 1 or from -1 to 1 */
interface Said {
  name: string;
  how: 'numbers' | 'small' | 'signed';
  size: number;
  /** where it is among a corner's words */
  at: number;
}
/** What there is to say about each corner of a shape, in what order, in words of 4 bytes. */
export interface Layout {
  readonly key: string;
  readonly words: number;
  readonly said: readonly Said[];
}
export const WORD = 4;

export type Kind = new (n: number) => THREE.TypedArray;
/** What kind of numbers something is said in. What's still packed says so itself (unread.ts): to ask that of its numbers would have them read. */
export const kindOf = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute) => (a as { kind?: Kind }).kind ?? ((a as THREE.BufferAttribute).array.constructor as Kind);

const layouts = new Map<string, Layout>();
/** Where it is comes first, so that whoever only wants that needn't know the rest. */
export function layoutOf({ attributes }: THREE.BufferGeometry): Layout {
  const names = Object.keys(attributes).filter((n) => n !== 'position').sort();
  const all = ['position', ...names].map((name) => {
    const { itemSize: size, normalized } = attributes[name];
    const kind = kindOf(attributes[name]);
    const small = normalized && size === 4;
    return { name, size, how: small && kind === Int8Array ? 'signed' : small && kind === Uint8Array ? 'small' : 'numbers' } as const;
  });
  return layoutFor(all);
}
/** The one for corners of which that's said. */
export const layoutFor = (all: Omit<Said, 'at'>[]) => laidOut(all.map((s) => `${s.name} ${s.how} ${s.size}`).join(', '), all);
function laidOut(key: string, all: Omit<Said, 'at'>[], words?: number) {
  const had = layouts.get(key);
  if (had) return had;
  let at = 0;
  const said = all.map((s) => {
    const it = { ...s, at };
    at += s.how === 'numbers' ? s.size : 1;
    return it;
  });
  const out = { key, words: words ?? at, said };
  layouts.set(key, out);
  return out;
}
/** The same corners, of which it's only told where they are. */
export const placesOnly = ({ words }: Layout) => laidOut(`position of ${words}`, [{ name: 'position', how: 'numbers', size: 3 }], words);

/** what both lists are bound as: what stands in for them until something's drawn, as three.js never sees the real ones (heap.ts) */
export const LISTS = 'lists';
// after what three.js itself has to say, so that this has the same place whether there are lists or not
const group = sharedUniformGroup(LISTS, 2);
export const corners = new THREE.StorageBufferAttribute(new Uint32Array(16), 1);
export const places = new THREE.StorageBufferAttribute(new Float32Array(16), 4);
const cornersList: Val = storage(corners, 'uint').toReadOnly().setGroup(group);
const placesList: Val = storage(places, 'vec4').toReadOnly().setGroup(group);

const Node = THREE.Node as unknown as new (type: string) => Val;
/** Something that's looked up for a corner. Three.js has its own attributes behave like this: asked for a pixel, it's what lies between those of the corners round it. */
class Pulled extends Node {
  static get type() {
    return 'Pulled';
  }
  // three.js leaves names that begin like this alone
  private _across?: Val;

  constructor(
    private _of: string,
    private _read: Val,
  ) {
    super(_of);
    this.global = true;
  }

  private from(b: Builder): Val {
    return b.shaderStage === 'vertex' ? this._read : (this._across ??= varying(this));
  }
  setup(b: Builder) {
    this.from(b).build(b);
  }
  analyze(b: Builder) {
    if (b.increaseUsage(this) === 1) this.from(b).build(b);
  }
  generate(b: Builder) {
    return this.from(b).build(b, this._of);
  }
}

const KINDS = ['', 'float', 'vec2', 'vec3', 'vec4'];
function lookUp({ how, size, at }: Said, words: number) {
  const word = (k: number): Val => cornersList.element(vertexIndex.mul(uint(words)).add(uint(at + k)));
  if (how !== 'numbers') return new Pulled('vec4', (how === 'signed' ? unpackSnorm4x8 : unpackUnorm4x8)(word(0)));
  const all = Array.from({ length: size }, (_, k) => uintBitsToFloat(word(k)));
  return new Pulled(KINDS[size], size === 1 ? all[0] : size === 2 ? vec2(all[0], all[1]) : size === 3 ? vec3(all[0], all[1], all[2]) : vec4(all[0], all[1], all[2], all[3]));
}

const looked = new WeakMap<Layout, Map<string, Val>>();
/** What a shader asks for of a corner, by name: always the same for the same, as three.js wants it. */
function lookedUp(l: Layout) {
  let all = looked.get(l);
  if (!all) looked.set(l, (all = new Map(l.said.map((s) => [s.name, lookUp(s, l.words)]))));
  return all;
}

/** where a thing stands: the rows of its matrix, and then its color, if it's one of many that each have their own */
export const ROWS = 4;
const row = (k: number): Val => placesList.element(instanceIndex.mul(uint(ROWS)).add(uint(k)));
const [x, y, z] = [row(0), row(1), row(2)];
const tint: Val = row(3).xyz;

const matrix: Val = mat4(vec4(x.x, y.x, z.x, 0), vec4(x.y, y.y, z.y, 0), vec4(x.z, y.z, z.z, 0), vec4(x.w, y.w, z.w, 1));
/** which way something faces, once it's been turned and stretched like that: the length doesn't matter */
const facing = (m: Val): Val => {
  const [a, b, c]: Val[] = [m.element(0).xyz, m.element(1).xyz, m.element(2).xyz];
  const s = sign(dot(a, cross(b, c)));
  return mat3(cross(b, c).mul(s), cross(c, a).mul(s), cross(a, b).mul(s));
};
const LISTED = new Map<Val, () => Val>([
  [modelWorldMatrix, () => matrix],
  [modelNormalMatrix, () => facing(matrix)],
]);
/** three.js works that out for each thing with every frame, and tells it as well */
const LOOSE = new Map<Val, () => Val>([[modelNormalMatrix, () => facing(modelWorldMatrix)]]);

/** What a stand-in (batches.ts) keeps with it, so that its shader looks things up. */
export interface Pull {
  layout: Layout;
  /** does each have a color of its own? */
  tinted: boolean;
}
const pullOf = (b: unknown) => ((b as Builder).object?.userData as { pull?: Pull } | undefined)?.pull;

/** Before a shader is made: have it look things up, if it's for something that's drawn from the lists. */
export function pulls(b: unknown) {
  const pull = pullOf(b);
  const all = pull && lookedUp(pull.layout);
  Object.assign((b as Builder).context, all ? { getAttribute: (name: string) => all.get(name) ?? null, overrideNodes: LISTED } : { overrideNodes: LOOSE });
}

/** Where a corner is, as the camera sees it, if it's looked up. Miles from the middle of the world, numbers of 32 bits are millimeters apart: so first how far it is from the camera, and only then which way. */
export function pulledView(b: unknown): Val | undefined {
  if (!pullOf(b)) return;
  const p = positionLocal;
  const away = vec3(dot(x.xyz, p), dot(y.xyz, p), dot(z.xyz, p)).add(vec3(x.w, y.w, z.w).sub(cameraPosition));
  return cameraViewMatrix.mul(vec4(away, 0)).xyz;
}

/** Its own color, if it's one of many that have one. */
export const pulledTint = (b: unknown): Val | undefined => (pullOf(b)?.tinted ? tint : undefined);
