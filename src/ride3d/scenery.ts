/**
 * Scenery that stays where it is: thousands of things, of which a picture shows a few hundred. All their shapes lie in a few
 * long lists on the graphics card, and so does where each stands (heap.ts), so drawing one takes no more than saying which
 * triangles, and at which place. The land is split into cells, and each knows those numbers for what's to be drawn in it, for
 * every kind of picture. They only change as you come nearer or get further away: how small a part of a house shows, or
 * whether a thing is near enough at all. For each picture those of all the cells in view are put together, sorted by what
 * things are made of (batches.ts).
 *
 * What a thing was made as is let go of: a mesh and its shape are some forty small objects to three.js. Now and then Safari
 * goes through all there is in memory, and the ride stands still for as long as that takes.
 */
import * as THREE from 'three/webgpu';
import { Batches, looksOf, Slots, Still, type Batch, type Draw } from './batches';
import { ready } from './book';
import type { Seer } from './crowd';
import { Corners, FAR_M, farMesh, farShape, isNear, mergeable, NEAR_AGAIN_M, piecesOf, SQUARE_M, type Near } from './far';
import { endFor, FIRST_M, itemSize, levelFor, solid, BIG, type Ends, type Levels } from './farParts';
import { Forms, type Form, type Heap } from './heap';
import type { Glance } from './hidden';
import { kindOf as numbersOf, ROWS } from './pulled';
import { measure } from './slim';
import type { Steps } from './steps';
import { awayFrom, View, type Block } from './view';

/** the smallest cells are this big, and things too big for them go in bigger ones (m) */
const CELL_M = 140;
/** things with more triangles than this get a cell to themselves, so they're only drawn when they're in view */
const HEAVY = 10_000;
/** many of the same that stand further apart than a few cells, as the stones along a whole road do, are split into squares (m) */
const SPLIT_M = 560;
/** more detail is drawn than there need be, as much as if it were this much nearer, and less again once that's this much more than enough */
const NEARER = 0.85;
const FARTHER = 1.6;
/** how much there is to draw is looked at again for so many things a frame, unless you've been put somewhere else, this far off (m) */
const AT_ONCE = 600;
const ELSEWHERE_M = 15;
/** the graphics card is handed so many bytes of shapes a frame for what comes into view. What's left waits for the next, but for what's this near (m) */
const BRING = 1 << 20;
const NEAR_M = 80;
/** and so many for what's hidden, or this near but not in view yet (m), so that it's there once it shows */
const AHEAD = 1 << 18;
const AHEAD_M = 500;
/** so many kinds are rehearsed together before you set off */
const TOGETHER = 24;
/** then the rest is shown to three.js a few at a time, once in so many frames, or more of it in each while nobody sees them */
const FEW = 8;
const EVERY = 8;
const MANY = 40;
/** what stands in the way of others: only what looks big, up to this far off (m), and the land, this many times as coarse as you see it */
const BLOCKS_M = 1500;
const COARSER = 4;
/** in the thick of the haze only outlines are left, against the sky: things have to be this many times as big to be drawn there */
const HAZY = 4;

/** How small things may look before they're left out, as a size (m) for each meter off: most things, and lamps and lit windows. */
export interface Smallest {
  least: number;
  lit: number;
}
interface Sizes {
  view: Smallest;
  mirror?: Smallest;
  /** how big a part has to be to cast a shadow in the wider pictures (m), if there are any */
  mid?: number;
  wide?: number;
  /** how far off the haze hides everything but outlines (m) */
  hazeM?: number;
}

/** so many things are given their places before there's a rest */
const SETTLE = 400;
/** what stands in a square is drawn both ways for this many frames when it goes from one to the other, as the new way takes some to get ready */
const BOTH = 90;

/** a cell as you see it; what's drawn of it before anything else; as the water sees it; as the sun does, in each of the pictures of its shadows; and what of it hides others (hidden.ts) */
const enum Look {
  Color,
  First,
  Mirrored,
  Sharp,
  Mid,
  Wide,
  Blocks,
}
const LOOKS = [Look.Color, Look.First, Look.Mirrored, Look.Sharp, Look.Mid, Look.Wide, Look.Blocks] as const;
/** the sharpest shadows show as much of a thing as you see */
const LOOKED_AT = LOOKS.filter((v) => v !== Look.Sharp);
/** what each who looks at it is shown */
const SHOWN: Record<Seer, Look> = { view: Look.Color, mirror: Look.Mirrored, sharp: Look.Sharp, mid: Look.Mid, wide: Look.Wide };

/** three.js tells apart these kinds of pictures: all of the sun's shadows are drawn alike. What is shown in each */
const WHO = ['view', 'mirror', 'mid'] as const satisfies Seer[];
const SHOWS = { view: [Look.First, Look.Color], mirror: [Look.Mirrored], mid: [Look.Sharp] } as const;
const forEachWho = <T>(make: () => T) => ({ view: make(), mirror: make(), mid: make() });

/** What a thing is drawn as in each picture that shows it: all of which that's the same have one in common. */
type As = readonly (Batch | undefined)[];

/** What's kept of a thing: a box round it, and what it takes to draw it. */
interface Thing extends Block {
  /** its place among all there are */
  readonly n: number;
  /** a ball round the middle of the box has all of it (m) */
  readonly r: number;
  readonly form: Form;
  readonly as: As;
  /** how many times it's there, and at which of all places the first is (pulled.ts) */
  readonly times: number;
  readonly from: number;
  readonly scale: number;
  /** is it a lamp or a lit window, and does it fade into the haze? */
  readonly lit: boolean;
  readonly fades: boolean;
  /** when it's there, if not always */
  near?: Near;
  readonly ends?: Ends;
  /** the ground: coarser and coarser */
  readonly levels?: Levels;
  /** many of the same: how big one is (m), and they're all left out at once when that's too small. The same goes for what says so itself (`userData.each`) */
  readonly each?: number;
  /** the square it's in, which from far off is drawn as one, and whether it's that one (far.ts) */
  readonly square?: Square;
  readonly whole: boolean;
}
interface Drawn extends Draw {
  readonly of: Thing;
}
/** A piece of the land, and all that stands in it that can be drawn as one. */
interface Square {
  readonly box: Block;
  readonly cells: Set<Cell>;
  far: boolean;
  /** until when it's drawn both ways, in frames */
  both: number;
}

class Cell implements Block {
  constructor(
    /** its place among all there are */
    readonly n: number,
    /** all in it lies on the land and lets it show through, so it's drawn after the other cells */
    readonly lies: boolean,
  ) {}
  x = 0;
  y = 0;
  z = 0;
  hx = -Infinity;
  hy = -Infinity;
  hz = -Infinity;
  readonly things: Thing[] = [];
  /** does the graphics card have all its shapes? */
  there = false;
  /** where the camera was when its detail was last looked at: nowhere if that's to be done again */
  private atX = NaN;
  private atY = 0;
  private atZ = 0;

  add(t: Thing) {
    this.things.push(t);
    for (const [c, h] of [['x', 'hx'], ['y', 'hy'], ['z', 'hz']] as const) {
      const [from, to] = [Math.min(this[c] - this[h], t[c] - t[h]), Math.max(this[c] + this[h], t[c] + t[h])];
      [this[c], this[h]] = [(from + to) / 2, (to - from) / 2];
    }
  }

  /** Has it yet to be looked at from about there? The further off it is, the less it matters how far exactly. */
  due(from: THREE.Vector3) {
    const dx = from.x - this.atX;
    const dy = from.y - this.atY;
    const dz = from.z - this.atZ;
    return !(Math.sqrt(dx * dx + dy * dy + dz * dz) < 1 + awayFrom(this, from) * 0.05);
  }
  looked({ x, y, z }: THREE.Vector3) {
    [this.atX, this.atY, this.atZ] = [x, y, z];
  }
  again() {
    this.atX = NaN;
  }
}

/** What there is for each kind of picture. */
class Picture {
  /** how much of each thing is drawn: so many of its triangles' corners, or for the ground, which of its levels, from 1 */
  much = new Uint32Array(0);
  /** the cells with anything to draw in them, and what that is, if it's been put together since it last changed */
  readonly cells = new Map<Cell, Drawn[] | undefined>();
}

/** how much of a cell is hidden */
const enum Hides {
  None,
  Some,
  All,
}
/** What stands behind something else, from you or in the water: each thing, how much of each cell, and by which glance that was (hidden.ts). */
class Behind {
  things = new Uint8Array(0);
  cells = new Uint8Array(0);
  by = new Int32Array(0);
}

/** Is it something for us, if it keeps still? */
export const drawable = (o: THREE.Object3D): o is THREE.Mesh => {
  const { isMesh, material } = o as THREE.Mesh;
  return !!isMesh && !Array.isArray(material) && (!material.transparent || material.userData.lies) && !material.userData.lively;
};

/** Those of many of the same that stand in one square. */
type Some = Pick<THREE.InstancedMesh, 'instanceMatrix' | 'instanceColor' | 'count'>;

/** Split many of the same that are spread out into squares, or nothing if they're close together. */
function split(many: THREE.InstancedMesh, ball: THREE.Sphere): Some[] | undefined {
  const { instanceMatrix: at, instanceColor: color, count } = many;
  // not those that are only worked out once they're near (late.ts)
  if (ball.radius < SPLIT_M || Object.getOwnPropertyDescriptor(at, 'array')?.get) return;
  const squares = new Map<string, number[]>();
  const p = new THREE.Vector3();
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    many.getMatrixAt(i, m);
    p.setFromMatrixPosition(m).applyMatrix4(many.matrixWorld);
    const key = `${Math.floor(p.x / SPLIT_M)} ${Math.floor(p.z / SPLIT_M)}`;
    const square = squares.get(key);
    if (square) square.push(i);
    else squares.set(key, [i]);
  }
  const pick = (a: THREE.InstancedBufferAttribute, square: number[]) => {
    const to = new Float32Array(square.length * a.itemSize);
    square.forEach((i, k) => {
      for (let j = 0; j < a.itemSize; j++) to[k * a.itemSize + j] = a.array[i * a.itemSize + j];
    });
    return new THREE.InstancedBufferAttribute(to, a.itemSize);
  };
  return [...squares.values()].map((square) => ({ instanceMatrix: pick(at, square), instanceColor: color && pick(color, square), count: square.length }));
}

/** Say where a thing stands, or each of many: the rows pulled.ts looks up, from the `n`th place on. */
function stand(own: THREE.Mesh, some: Some | undefined, rows: Float32Array, n: number) {
  const many = own as THREE.InstancedMesh;
  const { instanceMatrix, instanceColor, count } = some ?? many;
  const m = new THREE.Matrix4();
  for (let i = 0; i < (many.isInstancedMesh ? count : 1); i++) {
    if (many.isInstancedMesh) m.fromArray(instanceMatrix.array, i * 16).premultiply(own.matrixWorld);
    else m.copy(own.matrixWorld);
    const to = (n + i) * ROWS * 4;
    for (let k = 0; k < 12; k++) rows[to + k] = m.elements[(k % 4) * 4 + (k >> 2)];
    if (many.isInstancedMesh && instanceColor) for (let k = 0; k < 3; k++) rows[to + 12 + k] = instanceColor.array[i * 3 + k];
  }
}

/** One of something that moves, or a triangle of it, to have three.js work out how it's drawn. Those that are only worked out once they're near (late.ts) take a lot of memory. */
function guest(own: THREE.Mesh) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(own.geometry.attributes)) g.setAttribute(name, a as THREE.BufferAttribute);
  g.setIndex(own.geometry.index);
  g.boundingSphere = own.geometry.boundingSphere;
  g.setDrawRange(0, 3);
  const { isInstancedMesh, instanceColor } = own as THREE.InstancedMesh;
  const room = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(size), size);
  const o = isInstancedMesh ? Object.assign(new THREE.InstancedMesh(g, own.material, 0), { instanceMatrix: room(16), instanceColor: instanceColor && room(3), count: 1 }) : new THREE.Mesh(g, own.material);
  o.matrixWorld.copy(own.matrixWorld);
  o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
  return Object.assign(o, { castShadow: own.castShadow, receiveShadow: own.receiveShadow, renderOrder: own.renderOrder, frustumCulled: false });
}

/** Something found in the scene, and all it's in. */
export interface Found {
  own: THREE.Mesh;
  above: THREE.Object3D[];
}
/** The same, or some of it: see Thing. */
interface Item extends Found {
  some?: Some;
  /** a ball round all of them, if it's many of the same */
  ball?: THREE.Sphere;
  square?: Square;
  whole?: boolean;
}

/** Is it one of those, or in one? */
function within(o: THREE.Object3D, those: (THREE.Object3D | undefined)[]) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (those.includes(p)) return true;
  return false;
}

/** The kind of something that moves: all that share a shader and the way they're drawn are of one. */
export function kindOf(own: THREE.Mesh, mirrored: boolean) {
  const { isInstancedMesh, instanceColor } = own as THREE.InstancedMesh;
  const shape = Object.entries(own.geometry.attributes).map(([name, a]) => `${name} ${numbersOf(a).name} ${a.itemSize} ${a.normalized}`);
  return [looksOf(own.material as THREE.Material), own.receiveShadow, own.castShadow, !!isInstancedMesh, !!instanceColor, mirrored, ...shape.sort()].join();
}

/** Mark something as moving: three.js goes on drawing it, and anything in it. */
export function moves<O extends THREE.Object3D>(o: O) {
  o.userData.moves = true;
  return o;
}

/** A ball round all of them, or some, in the world. */
function ballOf(many: THREE.InstancedMesh, some?: Some) {
  measure(many.geometry);
  const all = some ? Object.assign(new THREE.InstancedMesh(many.geometry, many.material, 0), some) : many;
  all.computeBoundingSphere();
  return all.boundingSphere!.clone().applyMatrix4(many.matrixWorld);
}

/** A box round a mesh, in the world. */
function boxOf({ geometry, matrixWorld }: THREE.Mesh) {
  return measure(geometry).boundingBox!.clone().applyMatrix4(matrixWorld);
}
function blockOf({ min, max }: THREE.Box3): Block {
  return { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2, hx: (max.x - min.x) / 2, hy: (max.y - min.y) / 2, hz: (max.z - min.z) / 2 };
}

/** What's only needed while things are being taken out of the scene. */
interface Taking {
  first: boolean;
  forms: Forms;
  /** where everything stands */
  rows: Float32Array;
  /** cells by where they are, and what things are drawn as, by which batches those are */
  cells: Map<string, Cell>;
  as: Map<string, As>;
}

export class Scenery {
  /** what three.js finds in the scene in place of it all */
  readonly group: Still;
  /** what may stand in the way of others, for hidden.ts */
  readonly blocks: Still;
  readonly batches = new Batches();
  /** the lists on the graphics card, once there is one */
  heap?: Heap;
  private slots = new Slots();
  private cells: Cell[] = [];
  /** what three.js goes on drawing, as it lets things show through, but that's only there while you're near it */
  private comes: THREE.Object3D[] = [];
  private looks = LOOKS.map(() => new Picture());
  private behind = { view: new Behind(), mirror: new Behind() };
  private from = new THREE.Vector3(Infinity, 0, 0);
  private view = new View();

  constructor() {
    const heap = () => this.heap;
    this.group = new Still(heap);
    this.blocks = new Still(heap);
  }

  /**
   * Take everything that keeps still out of `scene`: all that isn't said to move (`moves`). What's in `unmirrored` doesn't
   * show in the water. Returns what it was, for whoever would like to check on it: nobody needs that any more.
   */
  *take(scene: THREE.Scene, unmirrored: (THREE.Object3D | undefined)[], { first, mirrored }: { first: boolean; mirrored: boolean }): Steps<Found[]> {
    scene.updateMatrixWorld();
    const found: Found[] = [];
    const look = (o: THREE.Object3D, above: THREE.Object3D[]) => {
      // whoever hides something will show it, one day
      if (o.userData.moves || !o.visible) return;
      if (drawable(o)) found.push({ own: o, above });
      for (const c of o.children) look(c, [...above, o]);
    };
    for (const c of scene.children) look(c, []);
    const items = found.flatMap(({ own, above }): Item[] => {
      const many = own as THREE.InstancedMesh;
      const ball = many.isInstancedMesh ? ballOf(many) : undefined;
      const parts = ball && split(many, ball);
      return parts ? parts.map((some) => ({ own, above, some, ball: ballOf(many, some) })) : [{ own, above, ball }];
    });
    yield;
    const all = [...items, ...(yield* this.squaresOf(items, unmirrored))];
    const timesOf = ({ own, some }: Item) => ((own as THREE.InstancedMesh).isInstancedMesh ? (some ?? (own as THREE.InstancedMesh)).count : 1);
    const taking: Taking = { first, forms: new Forms(), rows: new Float32Array(all.reduce((n, x) => n + timesOf(x), 0) * ROWS * 4), cells: new Map(), as: new Map() };
    let from = 0;
    for (const [n, item] of all.entries()) {
      if (n % SETTLE === SETTLE - 1) yield;
      const times = timesOf(item);
      this.settle(item, { n, from, times, mirrored: mirrored && ![item.own, ...item.above].some((o) => unmirrored.includes(o)) }, taking);
      from += times;
    }
    for (const x of this.looks) x.much = new Uint32Array(all.length);
    for (const x of [this.behind.view, this.behind.mirror]) [x.things, x.cells, x.by] = [new Uint8Array(all.length), new Uint8Array(this.cells.length), new Int32Array(this.cells.length).fill(-1)];
    yield;
    this.heap?.stand(taking.rows);
    for (const { own } of found) {
      // it may hold others that move
      if (own.children.length) this.standIn(own);
      own.removeFromParent();
    }
    for (const c of [...scene.children]) this.clear(c);
    scene.traverse((o) => o.userData.near && this.comes.push(o));
    scene.add(this.group);
    return found;
  }

  /** What a thing is drawn as in each picture that shows it. */
  private drawnAs(own: THREE.Mesh, { first, mirrored, whole = false }: { first: boolean; mirrored: boolean; whole?: boolean }): As {
    const { batches } = this;
    const { water } = (own.material as THREE.Material).userData;
    const { ends, levels, onLand, fineShadow } = own.userData;
    const as: (Batch | undefined)[] = LOOKS.map(() => undefined);
    as[Look.Color] = batches.seen(own);
    if (mirrored && !water) as[Look.Mirrored] = as[Look.Color];
    if (own.castShadow) as[Look.Sharp] = batches.casting(own);
    if (!fineShadow) as[Look.Mid] = as[Look.Wide] = as[Look.Sharp];
    const near = !!ends && !(own as THREE.InstancedMesh).isInstancedMesh && solid(own) && !whole;
    if (first && near) as[Look.First] = batches.far(own);
    // what grows on the land hides no more than that does
    if ((levels && !onLand) || near) as[Look.Blocks] = batches.far(own);
    return as;
  }

  /** Put a thing in its cell, as the `n`th there is, and say where it stands: at the places from `from` on. */
  private settle({ own, above, some, square, whole = false, ball: round }: Item, { n, from, times, mirrored }: { n: number; from: number; times: number; mirrored: boolean }, { first, forms, rows, cells, as }: Taking) {
    const g = measure(own.geometry);
    const many = own as THREE.InstancedMesh;
    const mat = own.material as THREE.MeshLambertMaterial;
    const { ends, levels, each } = own.userData as { ends?: Ends; levels?: Levels; each?: number };
    const form = forms.of(g);
    const { center, radius } = round ?? g.boundingSphere!.clone().applyMatrix4(own.matrixWorld);
    const block = blockOf(many.isInstancedMesh ? new THREE.Sphere(center, radius).getBoundingBox(new THREE.Box3()) : boxOf(own));
    const drawn = this.drawnAs(own, { first, mirrored, whole });
    const alike = drawn.map((b) => b?.id).join();
    if (!as.has(alike)) as.set(alike, drawn);
    const thing: Thing = {
      ...block,
      n,
      // it's round the same middle but for rounding
      r: radius + center.distanceTo(new THREE.Vector3(block.x, block.y, block.z)),
      form,
      as: as.get(alike)!,
      times,
      from,
      scale: own.matrixWorld.getMaxScaleOnAxis(),
      lit: !!(mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial,
      fades: (mat as unknown as { fog?: boolean }).fog !== false,
      near: [own, ...above].find((o) => o.userData.near)?.userData.near as Near | undefined,
      ends: many.isInstancedMesh ? undefined : ends,
      levels,
      each: each ?? (many.isInstancedMesh ? itemSize(many) : undefined),
      square,
      whole,
    };
    if (mat.map) this.hang(mat.map, thing);
    stand(own, some, rows, from);
    const cell = this.cellFor(thing, cells, { lies: !!mat.userData.lies, alone: whole || (!many.isInstancedMesh && form.faces.n > HEAVY * 3) });
    cell.add(thing);
    square?.cells.add(cell);
  }

  /** Does something in it, or it in something, come and go, or not show in the water? */
  private apart({ own, above }: Found, unmirrored: (THREE.Object3D | undefined)[]) {
    return [own, ...above].some((o) => o.userData.near || unmirrored.includes(o));
  }

  /** Put what can be drawn as one from far off in squares, and make what's drawn then. */
  private *squaresOf(items: Item[], unmirrored: (THREE.Object3D | undefined)[]): Steps<Item[]> {
    const boxFor = ({ own, ball }: Item) => (ball ? ball.getBoundingBox(new THREE.Box3()) : boxOf(own));
    // which one each of them is in, or that it's in none
    const which = ready(items.length, () => {
      const known = new Map<string, number>();
      return items.map((item) => {
        if (!mergeable(item.own as THREE.InstancedMesh, item.some) || this.apart(item, unmirrored)) return -1;
        const { min, max } = boxFor(item);
        const [wide, deep] = [max.x - min.x, max.z - min.z];
        if (Math.max(wide, deep) > SQUARE_M * 1.5) return -1;
        const key = `${Math.floor((min.x + wide / 2) / SQUARE_M)} ${Math.floor((min.z + deep / 2) / SQUARE_M)}`;
        if (!known.has(key)) known.set(key, known.size);
        return known.get(key)!;
      });
    });
    const all: Item[][] = [];
    which.forEach((k, i) => k >= 0 && (all[k] ??= []).push(items[i]));
    const corners = new Corners();
    const made: Item[] = [];
    for (const those of all) {
      if (those.length < 2) continue;
      yield;
      const box = those.reduce((b, item) => b.union(boxFor(item)), new THREE.Box3());
      const far = ready(those.length, () => farShape(those.flatMap(({ own, some }) => piecesOf(own, some)), box.getCenter(new THREE.Vector3()), corners));
      if (!far) continue;
      const square: Square = { box: blockOf(box), cells: new Set(), far: false, both: 0 };
      this.squares.push(square);
      for (const item of those) item.square = square;
      made.push({ own: farMesh(far), above: [], square, whole: true });
    }
    return made;
  }

  private squares: Square[] = [];
  /** Which squares are drawn as one, seen from there? `jumped`: from one frame to the next. */
  private changeSquares(from: THREE.Vector3, jumped: boolean) {
    for (const s of this.squares) {
      const away = awayFrom(s.box, from);
      const far = away > (s.far ? NEAR_AGAIN_M : FAR_M);
      if (far !== s.far) [s.far, s.both] = [far, jumped ? this.frame : this.frame + BOTH];
      else if (s.both !== this.frame) continue;
      for (const c of s.cells) c.again();
    }
  }

  /** Take out what has nothing to draw left in it, or it would still be looked through for every picture. Is there anything? */
  private clear(o: THREE.Object3D): boolean {
    const some = o.children.length ? [...o.children].map((c) => this.clear(c)).some((x) => x) : false;
    const { isMesh, isLight, isLine, isPoints, isSprite } = o as unknown as Record<string, boolean | undefined>;
    if (some || isMesh || isLight || isLine || isPoints || isSprite || o.userData.weebles) return true;
    o.removeFromParent();
    return false;
  }

  /** Put something empty in the place of a mesh with others in it. */
  private standIn(own: THREE.Mesh) {
    const o = new THREE.Group();
    o.position.copy(own.position);
    o.quaternion.copy(own.quaternion);
    o.scale.copy(own.scale);
    o.visible = own.visible;
    o.add(...own.children);
    own.parent!.add(o);
  }

  /** The cell for a thing, or for that alone. */
  private cellFor({ n, x, z, r }: Thing, cells: Taking['cells'], { lies, alone }: { lies: boolean; alone: boolean }) {
    const size = CELL_M * 2 ** Math.max(0, Math.ceil(Math.log2((2 * r) / CELL_M)));
    const key = alone ? `${n}` : `${size} ${Math.floor(x / size)} ${Math.floor(z / size)} ${lies}`;
    let cell = cells.get(key);
    if (!cell) {
      cells.set(key, (cell = new Cell(this.cells.length, lies)));
      this.cells.push(cell);
    }
    return cell;
  }

  /** Before each frame: see to it that what's near enough is drawn in enough detail, seen from `from`. */
  update(from: THREE.Vector3, sizes: Sizes) {
    const jumped = from.distanceTo(this.from) > ELSEWHERE_M;
    this.from.copy(from);
    this.frame++;
    for (const o of this.comes) o.visible = isNear(o.userData.near as Near, from);
    this.changeSquares(from, jumped);
    // they're as good as constant, but only known once they've been drawn
    const { mid = 0, wide = 0 } = sizes;
    if (Math.abs(mid - this.shades.mid) > mid * 0.2 || Math.abs(wide - this.shades.wide) > wide * 0.2) {
      this.shades = { mid, wide };
      for (const cell of this.cells) cell.again();
    }
    this.coming = jumped ? Infinity : BRING;
    // a shape that took more than there was for a frame has the next ones wait
    this.ahead = Math.min(AHEAD, this.ahead + AHEAD);
    let left = jumped ? Infinity : AT_ONCE;
    for (const cell of this.cells) {
      if (!cell.due(from)) continue;
      if (left <= 0) break;
      left -= cell.things.length;
      this.fit(cell, from, sizes);
      cell.looked(from);
    }
  }

  /** Look at how much of everything in a cell is to be drawn. */
  private fit(cell: Cell, from: THREE.Vector3, sizes: Sizes) {
    const { looks } = this;
    // a bit for each picture
    let changed = 0;
    for (const t of cell.things) {
      const shows = !t.near || isNear(t.near, from);
      const away = Math.max(0, awayOf(t, from));
      for (const v of LOOKED_AT) {
        if (!t.as[v]) continue;
        const now = looks[v].much[t.n];
        // enough, and not far too much
        if (shows ? now >= this.need(t, v, away, away, sizes) && now <= this.need(t, v, away / FARTHER, away, sizes) : !now) continue;
        const next = shows ? this.need(t, v, away * NEARER, away, sizes) : 0;
        if (next === now) continue;
        this.draw(t, v, next);
        changed |= 1 << v;
        if (v === Look.Color && t.as[Look.Sharp]) {
          this.draw(t, Look.Sharp, next);
          changed |= 1 << Look.Sharp;
        }
      }
    }
    if (!changed) return;
    for (const v of LOOKS) {
      if (!(changed & (1 << v))) continue;
      const { much, cells } = looks[v];
      if (cell.things.some((t) => much[t.n])) cells.set(cell, undefined);
      else cells.delete(cell);
    }
  }

  /** Draw this `much` of a thing from now on. */
  private draw({ n, form }: Thing, v: Look, much: number) {
    const all = this.looks[v].much;
    if (!all[n] !== !much) form.uses += much ? 1 : -1;
    all[n] = much;
  }

  /** How much of a thing `away` meters off there has to be in a picture, if it were `m` meters off. */
  private need(t: Thing, v: Look, m: number, away: number, { view, mirror, hazeM = Infinity }: Sizes): number {
    const { square } = t;
    // is it drawn like this, or as part of its square?
    const turn = !square || square.far === t.whole || this.frame < square.both;
    const least = t.lit ? view.lit : view.least;
    switch (v) {
      case Look.Color:
        return turn ? upTo(t, m, least, hazeM) : 0;
      case Look.Mirrored:
        return turn && mirror ? upTo(t, m, t.lit ? mirror.lit : mirror.least, hazeM) : 0;
      // up close, whatever is as big as it would have to be a few meters away
      case Look.First:
        return away < FIRST_M ? upTo(t, Math.max(m, 10), view.least * BIG, hazeM) : 0;
      case Look.Blocks:
        return t.levels ? levelFor(t.levels, m, view.least * COARSER) : away < BLOCKS_M ? upTo(t, Math.max(m, 10), view.least * BIG, hazeM) : 0;
      default: {
        // the sun is as far from everything, and what's too small for you to see needs no shadow either
        const shade = v === Look.Mid ? this.shades.mid : this.shades.wide;
        return shade ? Math.min(upTo(t, m, least, hazeM), upTo(t, 1, shade, hazeM)) : 0;
      }
    }
  }

  /** What there is to draw of a cell in a picture: the graphics card has its shapes. */
  private drawsOf(cell: Cell, v: Look) {
    const { much, cells } = this.looks[v];
    let draws = cells.get(cell);
    if (!draws) cells.set(cell, (draws = cell.things.flatMap((t) => (much[t.n] ? this.drawOf(t, v, much[t.n]) : []))));
    return draws;
  }
  private drawOf(t: Thing, v: Look, much: number): Drawn {
    const shape = this.heap!.shape(t.form, this.makeRoom);
    const level = t.levels?.[much - 1];
    return { of: t, slot: this.slots.of(t.as[v]!, shape), count: level?.count ?? much, times: t.times, first: shape.first + (level?.start ?? 0), base: shape.base, from: t.from };
  }

  /** Give the graphics card all the shapes of a cell there's something to draw of. How many bytes was that? */
  private bring(cell: Cell) {
    const heap = this.heap!;
    const before = heap.given;
    for (const t of cell.things) if (this.looks.some(({ much }) => much[t.n])) heap.shape(t.form, this.makeRoom);
    cell.there = true;
    return heap.given - before;
  }

  /** The lists are full: let go of so many bytes of shapes that nothing is drawn of from here, those that are the furthest off first. They're handed over again when you come back. Were there any? */
  private makeRoom = (enough: number) => {
    const heap = this.heap!;
    let bytes = 0;
    for (const [cell] of this.cells.map((c) => [c, awayFrom(c, this.from)] as const).sort(([, a], [, b]) => b - a)) {
      const { things } = cell;
      for (const { form } of things) if (!form.uses) bytes += heap.leave(form);
      // it's as if it was never here
      if (things.every((t) => !t.form.uses)) cell.there = false;
      if (bytes >= enough) break;
    }
    return bytes > 0;
  };

  /** what three.js hasn't been shown yet, for each kind of picture: one of each kind of thing, the nearest first, and all the rest, the nearest last */
  private kinds = forEachWho((): Batch[] => []);
  private rest = forEachWho((): Batch[] => []);
  /** and what anything is drawn as that may stand in the way (hidden.ts): that's only a few */
  private blocking: Batch[] = [];
  /** what's its turn in this frame */
  private now = forEachWho((): Batch[] => []);
  /** the kinds it has been or will be */
  private known = forEachWho(() => new Set<number>());
  /** one of each kind of thing that moves; the last is the next */
  private strange: { own: THREE.Mesh; mirrored: boolean }[] = [];
  /** those whose turn it is, and how each is still to be seen: the last is now, or all at once */
  private guests: { mesh: THREE.Mesh; as: Seer[] }[] = [];
  private together = false;

  /** There will be something like this: have three.js shown it with the next pictures, unless it knows that kind already (warmUp.ts). */
  expect(own: THREE.Mesh) {
    this.introduce(this.drawnAs(own, { first: true, mirrored: true }));
  }
  private introduce(as: As) {
    for (const who of WHO) for (const v of SHOWS[who]) {
      const b = as[v];
      if (!b || this.known[who].has(b.kind)) continue;
      this.known[who].add(b.kind);
      this.kinds[who].push(b);
    }
  }
  /** for how many kinds that's so */
  get expected() {
    return Math.max(...WHO.map((who) => this.kinds[who].length));
  }
  /** The next few, in the pictures that are drawn from now on. */
  introduceNext(n: number) {
    for (const who of WHO) this.now[who] = this.kinds[who].splice(0, n);
  }

  /**
   * The first of a new kind of thing holds up the picture while three.js works out how it's drawn, and you'd come upon
   * several at a time. So one of each is drawn before you set off, a single triangle of it: those near `from` first. A kind
   * is all that share a shader: there are some fifty, for thousands of things. `moving` is what else there is, but this.
   */
  startRehearsing(from: THREE.Vector3, moving: (THREE.Object3D | undefined)[] = [], unmirrored: (THREE.Object3D | undefined)[] = []) {
    // how near there's something that's drawn as that
    const nearest = new Map<As, number>();
    for (const { things } of this.cells) for (const t of things) nearest.set(t.as, Math.min(nearest.get(t.as) ?? Infinity, awayOf(t, from)));
    const those = [...nearest].sort(([, a], [, b]) => a - b).map(([as]) => as);
    for (const as of those) this.introduce(as);
    this.blocking = [...new Set(those.flatMap((as) => as[Look.Blocks] ?? []))];
    for (const who of WHO) {
      const all = new Set(those.flatMap((as) => SHOWS[who].flatMap((v) => as[v] ?? [])));
      for (const b of this.kinds[who]) all.delete(b);
      this.rest[who] = [...all].reverse().filter((b) => {
        const { map } = b.mesh.material as THREE.MeshLambertMaterial;
        if (!map || !this.blank.has(map)) return true;
        this.waiting.set(map, [...(this.waiting.get(map) ?? []), { who, b }]);
        return false;
      });
    }
    const mirrors = those.some((as) => as[Look.Mirrored]);
    const strange = new Map<string, Scenery['strange'][number]>();
    for (const top of moving)
      top?.traverse((o) => {
        const own = o as THREE.Mesh;
        if (!own.isMesh || Array.isArray(own.material)) return;
        const mirrored = mirrors && !own.material.userData.water && !within(o, unmirrored);
        const kind = kindOf(own, mirrored);
        if (!strange.has(kind)) strange.set(kind, { own, mirrored });
      });
    this.strange = [...strange.values()].reverse();
  }

  /** Is there any left? */
  get rehearsing() {
    return this.strange.length + this.guests.length + this.expected > 0;
  }
  /** And of all the rest? */
  get introducing() {
    return WHO.some((who) => this.rest[who].length > 0);
  }
  /** how many of those have their turn in this frame */
  private some = 0;

  /**
   * Before each frame: on to the next, or to the next way of seeing the same. One a frame while riding, so that what they
   * take doesn't pile up; `together`, several and in every way at once, while nobody is looking yet. `unseen`: nobody is now.
   */
  rehearse(scene: THREE.Scene, together = false, unseen = together) {
    const n = together ? TOGETHER : 1;
    this.some = unseen ? MANY : this.frame % EVERY ? 0 : FEW;
    this.introduceNext(n);
    for (const g of this.guests) {
      if (this.together) g.as = [];
      else g.as.pop();
      if (!g.as.length) g.mesh.removeFromParent();
    }
    this.guests = this.guests.filter((g) => g.as.length);
    if (this.guests.length) return;
    this.together = together;
    for (const { own, mirrored } of this.strange.splice(-n).reverse()) {
      const mesh = guest(own);
      this.guests.push({ mesh, as: [...(mirrored ? ['mirror' as const] : []), ...(mesh.castShadow ? ['mid' as const] : []), 'view'] });
      scene.add(mesh);
    }
  }

  /** what each picture is on */
  private pictures = new Map<THREE.Texture, Thing[]>();
  /** those the graphics card has yet to be given, */
  private blank = new Set<THREE.Texture>();
  /** and what they're on: three.js is shown that after, or it would have them painted there and then */
  private waiting = new Map<THREE.Texture, { who: (typeof WHO)[number]; b: Batch }[]>();
  private hang(map: THREE.Texture, on: Thing) {
    const had = this.pictures.get(map);
    if (had) return void had.push(on);
    this.pictures.set(map, [on]);
    this.blank.add(map);
    if (map.userData.comesAndGoes) map.addEventListener('dispose', () => this.blank.add(map));
  }
  /** painted, and up next for the graphics card */
  private painted?: THREE.Texture;
  /**
   * Paint the nearest picture that the graphics card doesn't have yet, if there's one within `reach` (m), or give it the one
   * that's painted: a big sign takes a moment for either. Those that are there for good count from as far off as `ever`. Was
   * there anything to do?
   */
  paintAhead(renderer: { initTexture(t: THREE.Texture): void }, reach: number, ever = reach) {
    const { painted } = this;
    this.painted = undefined;
    if (painted) {
      renderer.initTexture(painted);
      for (const { who, b } of this.waiting.get(painted) ?? []) this.rest[who].push(b);
      this.waiting.delete(painted);
      return true;
    }
    let next: THREE.Texture | undefined;
    let least = Infinity;
    for (const map of this.blank) {
      const most = map.userData.comesAndGoes ? reach : ever;
      for (const t of this.pictures.get(map)!) {
        const away = awayOf(t, this.from);
        if (away < most && away < least) [next, least] = [map, away];
      }
    }
    if (!next) return false;
    this.blank.delete(next);
    // it's painted when somebody looks at it (signs.ts)
    void next.image;
    this.painted = next;
    return true;
  }

  private frame = 0;
  private shades = { mid: 0, wide: 0 };
  /** how many more bytes of shapes may be handed over in this frame, for what's come into view, and for what may do so soon */
  private coming = Infinity;
  private ahead = 0;
  /** Does the graphics card have what's in a cell that's in view, or can it be given that now? */
  private admit(cell: Cell) {
    if (cell.there) return true;
    if (!this.heap || (this.coming <= 0 && awayFrom(cell, this.from) > NEAR_M)) return false;
    this.coming -= this.bring(cell);
    return true;
  }

  /** What was last seen to be in the way, if anything is known, and which look that was. */
  glance?: { glance: Glance; version: number };
  /** How much of this cell is hidden? If it's all of it, what's in it may as well be handed over for when it no longer is. */
  private judge(cell: Cell, as: 'view' | 'mirror'): Hides {
    const { glance } = this;
    if (!glance) return Hides.None;
    const { n } = cell;
    const { things, cells, by } = this.behind[as];
    if (by[n] !== glance.version) {
      by[n] = glance.version;
      const hides = (b: Block) => glance.glance.hides(b, as === 'mirror');
      cells[n] = hides(cell) ? Hides.All : this.judgeEach(cell, this.looks[SHOWN[as]].much, things, hides);
    }
    if (cells[n] === Hides.All && !cell.there && this.ahead > 0 && this.heap) this.ahead -= this.bring(cell);
    return cells[n];
  }
  private judgeEach({ things }: Cell, much: Uint32Array, hidden: Uint8Array, hides: (b: Block) => boolean) {
    let [some, all] = [false, true];
    for (const t of things) {
      if (!much[t.n]) continue;
      if ((hidden[t.n] = +hides(t))) some = true;
      else all = false;
    }
    return all ? Hides.All : some ? Hides.Some : Hides.None;
  }

  /** The nearest cell that hasn't been in view yet: round the next corner, most likely. */
  private nearestNew() {
    let best: Cell | undefined;
    let least = AHEAD_M;
    for (const cell of this.looks[Look.Color].cells.keys()) {
      if (cell.there) continue;
      const away = awayFrom(cell, this.from);
      if (away < least) [best, least] = [cell, away];
    }
    return best;
  }

  /** Add what's in view of all that, but for what's `hidden`. */
  private pick(all: Drawn[], to: Draw[], whole: boolean, hidden?: Uint8Array) {
    for (const d of all) if ((whole || this.view.sees(d.of)) && !hidden?.[d.of.n]) to.push(d);
  }

  /** Before anything is drawn from a camera: put together what it sees. */
  seenBy(camera: THREE.Camera, as: Seer) {
    for (const g of this.guests) g.mesh.visible = this.together ? g.as.includes(as) : g.as.at(-1) === as;
    this.view.look(camera);
    const which = SHOWN[as];
    const behind = as === 'view' || as === 'mirror' ? as : undefined;
    const runs = this.group.for(camera);
    const [before, seen, after] = runs.parts;
    before.length = seen.length = after.length = 0;
    // most have nothing in them that's big enough to be seen from here
    for (const cell of this.looks[which].cells.keys()) {
      const inView = this.view.sees(cell);
      if (!inView) continue;
      const hides = behind ? this.judge(cell, behind) : Hides.None;
      if (hides === Hides.All || !this.admit(cell)) continue;
      const whole = inView > 1;
      const hidden = behind && hides ? this.behind[behind].things : undefined;
      if (as === 'view' && this.looks[Look.First].cells.has(cell)) this.pick(this.drawsOf(cell, Look.First), before, whole, hidden);
      this.pick(this.drawsOf(cell, which), cell.lies ? after : seen, whole, hidden);
    }
    // unless there was a lot to hand over already
    if (as === 'view' && this.heap && this.ahead > 0 && this.coming >= BRING) {
      const next = this.nearestNew();
      if (next) this.ahead -= this.bring(next);
    }
    runs.lay();
    if (as !== 'sharp' && as !== 'wide') {
      const now = this.now[as].splice(0);
      const rest = this.rest[as];
      runs.coming.push(...(now.length ? now : rest.splice(Math.max(0, rest.length - this.some))));
    }
  }

  /** What may stand in the way of others in the view of `camera`, for a picture from `by` (hidden.ts). */
  standing(camera: THREE.Camera, by: THREE.Camera) {
    this.view.look(camera);
    const runs = this.blocks.for(by);
    runs.coming.push(...this.blocking.splice(0));
    const [, all] = runs.parts;
    all.length = 0;
    for (const cell of this.looks[Look.Blocks].cells.keys()) {
      const inView = this.view.sees(cell);
      if (inView && this.admit(cell)) this.pick(this.drawsOf(cell, Look.Blocks), all, inView > 1);
    }
    runs.lay();
  }

  /** Have three.js draw it all anew: something's changed about how it's drawn, and maybe about how near you have to be for some of it. */
  again() {
    for (const who of WHO) this.known[who].clear();
    this.group.again();
    this.blocks.again();
    for (const cell of this.cells) cell.again();
  }

  /** What it's all made of, which is the world's to throw away. */
  get materials() {
    return this.batches.materials;
  }

  dispose() {
    this.batches.dispose();
    this.heap?.dispose();
  }
}

/** How far the nearest of a thing may be from there (m): less than 0 if that's in the ball round it. */
function awayOf({ x, y, z, r }: Thing, from: THREE.Vector3) {
  const [dx, dy, dz] = [from.x - x, from.y - y, from.z - z];
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}

/** How much of a thing to draw from `m` meters off, with nothing left out that's bigger than `least` for each meter: see `much`. */
function upTo(t: Thing, m: number, least: number, hazeM: number) {
  const hazy = t.fades && m > hazeM ? HAZY : 1;
  if (t.levels) return levelFor(t.levels, m, least * hazy);
  const small = m * least * hazy;
  const all = t.form.faces.n;
  if (t.each !== undefined) return t.each < small ? 0 : all;
  return t.ends ? (endFor(t.ends, small / t.scale) ?? all) : all;
}
