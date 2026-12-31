/**
 * Scenery that stays where it is: thousands of things, of which a picture shows a few hundred. All their shapes lie in a few
 * long lists on the graphics card, and so does where each stands (heap.ts), so drawing one takes no more than saying which
 * triangles, and at which place. The land is split into cells, and each knows those numbers for what's to be drawn in it, for
 * every kind of picture. They only change as you come nearer or get further away: how small a part of a house shows, or
 * whether a thing is near enough at all. For each picture those of all the cells in view are put together, sorted by what
 * things are made of (batches.ts).
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batches, looksOf, Slots, Still, type Batch, type Draw, type Slot } from './batches';
import type { Seer } from './crowd';
import { Corners, FAR_M, farMesh, mergeable, NEAR_AGAIN_M, piecesOf, SQUARE_M } from './far';
import { endFor, FIRST_M, itemSize, levelFor, solid, BIG, type Ends, type Levels } from './farParts';
import type { Heap } from './heap';
import type { Glance } from './hidden';
import { ROWS } from './pulled';
import { forgetful, measure } from './slim';

/** the smallest cells are this big, and things too big for them go in bigger ones (m) */
const CELL_M = 140;
/** things with more triangles than this get a cell to themselves, so they're only drawn when they're in view */
const HEAVY = 10_000;
/** many of the same that stand further apart than a few cells, as the stones along a whole road do, are split into squares (m) */
const SPLIT_M = 560;
/** roads and the like are joined over squares this big (m) */
const JOINED_M = 2240;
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
const TOGETHER = 6;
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

/** what stands in a square is drawn both ways for this many frames when it goes from one to the other, as the new way takes some to get ready */
const BOTH = 90;

/** a cell as you see it; what's drawn of it before anything else; as the water sees it; as the sun does, in each of the pictures of its shadows; and what of it hides others (hidden.ts) */
const enum View {
  Color,
  First,
  Mirrored,
  Sharp,
  Mid,
  Wide,
  Blocks,
}
const VIEWS = [View.Color, View.First, View.Mirrored, View.Sharp, View.Mid, View.Wide, View.Blocks] as const;
/** the sharpest shadows show as much of a thing as you see */
const LOOKED_AT = VIEWS.filter((v) => v !== View.Sharp);
/** what each who looks at it is shown */
const SHOWN: Record<Seer, View> = { view: View.Color, mirror: View.Mirrored, sharp: View.Sharp, mid: View.Mid, wide: View.Wide };

/** three.js tells apart these kinds of pictures: all of the sun's shadows are drawn alike. What is shown in each */
const WHO = ['view', 'mirror', 'mid'] as const satisfies Seer[];
const SHOWS = { view: [View.First, View.Color], mirror: [View.Mirrored], mid: [View.Sharp] } as const;
const forEachWho = <T>(make: () => T) => ({ view: make(), mirror: make(), mid: make() });

interface Thing {
  /** what it was made as, which isn't in the scene any more, and what that was in: those say if it's to be seen */
  own: THREE.Mesh;
  above: THREE.Object3D[];
  /** many of the same: how many there were in all */
  all?: number;
  ends?: Ends;
  /** the ground: coarser and coarser */
  levels?: Levels;
  /** many of the same: how big one is (m), and they're all left out at once when that's too small. The same goes for what says so itself (`userData.each`) */
  each?: number;
  /** does it fade into the haze? */
  fades: boolean;
  count: number;
  scale: number;
  ball: THREE.Sphere;
  box: THREE.Box3;
  lit: boolean;
  /** how many times it's there, and at which of all places the first is (pulled.ts) */
  times: number;
  from: number;
  /** what it's drawn as in each picture that shows it, and in which lists that is, once it's there */
  as: (Batch | undefined)[];
  slots: (Slot | undefined)[];
  /** how much of it is drawn there: so many of its triangles' corners, or for the ground, which of its levels, from 1 */
  much: number[];
  /** does something stand in front of it, as you see it and in the water: see `judge` */
  hidden: { view: boolean; mirror: boolean };
  /** the square it's in, which from far off is drawn as one, and whether it's that one (far.ts) */
  square?: Square;
  whole?: boolean;
}
interface Drawn extends Draw {
  readonly of: Thing;
}
/** A piece of the land, and all that stands in it that can be drawn as one. */
interface Square {
  box: THREE.Box3;
  cells: Set<Cell>;
  far: boolean;
  /** until when it's drawn both ways, in frames */
  both: number;
}

class Cell {
  /** `lies`: all in it lies on the land and lets it show through, so it's drawn after the other cells */
  constructor(readonly lies: boolean) {}
  readonly box = new THREE.Box3();
  readonly things: Thing[] = [];
  /** what's drawn of it in each picture, and whether that has changed since it was put together */
  readonly draws = VIEWS.map((): Drawn[] => []);
  readonly stale = VIEWS.map(() => false);
  /** is anything left to draw in each? */
  readonly some = VIEWS.map(() => false);
  /** where the camera was when its detail was last looked at */
  at?: THREE.Vector3;
  /** does the graphics card have all its shapes? */
  there = false;
  /** is some of it hidden, or all, from you and in the water, and by which glance (hidden.ts)? */
  readonly hidden = { view: { some: false, all: false, judged: -1 }, mirror: { some: false, all: false, judged: -1 } };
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
interface Found {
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

/**
 * Roads, verges and shores come in hundreds of pieces of a few materials: join those that lie in the same square of the land.
 * Only what's always drawn whole, as buildings and the ground have detail of their own to leave out.
 */
function joinAlike(found: Found[], may: (f: Found) => boolean): Found[] {
  const alike = new Map<string, Found[]>();
  const rest: Found[] = [];
  for (const f of found) {
    const { geometry: g, material, userData, matrixWorld, castShadow, receiveShadow, renderOrder, children } = f.own;
    const mat = material as THREE.Material;
    if ((f.own as THREE.InstancedMesh).isInstancedMesh || userData.ends || userData.levels || userData.each || mat.userData.water || children.length || !may(f) || mergeable(f.own as THREE.InstancedMesh)) {
      rest.push(f);
      continue;
    }
    const { x, z } = boxOf(f.own).getCenter(new THREE.Vector3());
    const shape = Object.entries(g.attributes).map(([name, a]) => `${name} ${a.array.constructor.name} ${a.itemSize} ${a.normalized}`).sort();
    const key = [mat.uuid, castShadow, receiveShadow, renderOrder, !!g.index, ...shape, ...matrixWorld.elements, Math.floor(x / JOINED_M), Math.floor(z / JOINED_M)].join();
    const had = alike.get(key);
    if (had) had.push(f);
    else alike.set(key, [f]);
  }
  for (const those of alike.values()) {
    const [{ own, above }] = those;
    const g = those.length > 1 ? mergeGeometries(those.map((f) => f.own.geometry)) : null;
    if (!g) {
      rest.push(...those);
      continue;
    }
    forgetful(g);
    for (const f of those) f.own.removeFromParent();
    const one = new THREE.Mesh(g, own.material);
    Object.assign(one, { castShadow: own.castShadow, receiveShadow: own.receiveShadow, renderOrder: own.renderOrder, userData: own.userData });
    own.matrixWorld.decompose(one.position, one.quaternion, one.scale);
    one.updateMatrix();
    one.matrixWorld.copy(own.matrixWorld);
    // in the place of the first, but not of what that's in, whose place it already has
    rest.push({ own: one, above: above.slice(0, 0) });
  }
  return rest;
}

/** Is it one of those, or in one? */
function within(o: THREE.Object3D, those: (THREE.Object3D | undefined)[]) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (those.includes(p)) return true;
  return false;
}

/** The kind of something that moves: all that share a shader and the way they're drawn are of one. */
export function kindOf(own: THREE.Mesh, mirrored: boolean) {
  const { isInstancedMesh, instanceColor } = own as THREE.InstancedMesh;
  const shape = Object.entries(own.geometry.attributes).map(([name, a]) => `${name} ${a.array.constructor.name} ${a.itemSize} ${a.normalized}`);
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

export class Scenery {
  /** what three.js finds in the scene in place of it all */
  readonly group: Still;
  /** what may stand in the way of others, for hidden.ts */
  readonly blocks: Still;
  /** what was in the scene before, whose materials and shapes are still in use */
  readonly kept = new THREE.Group();
  readonly batches = new Batches();
  /** the lists on the graphics card, once there is one */
  heap?: Heap;
  private slots = new Slots();
  /** where everything stands */
  private rows = new Float32Array(0);
  private cells = new Map<string, Cell>();
  /** those with anything to draw in them, for each picture */
  private busy = VIEWS.map(() => new Set<Cell>());
  private from = new THREE.Vector3(Infinity, 0, 0);
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();

  constructor() {
    const heap = () => this.heap;
    this.group = new Still(heap);
    this.blocks = new Still(heap);
  }

  /** Take everything that keeps still out of `scene`: all that isn't said to move (`moves`). What's in `unmirrored` doesn't show in the water. */
  take(scene: THREE.Scene, unmirrored: (THREE.Object3D | undefined)[], { first, mirrored }: { first: boolean; mirrored: boolean }) {
    scene.updateMatrixWorld();
    const found: Found[] = [];
    const look = (o: THREE.Object3D, above: THREE.Object3D[]) => {
      if (o.userData.moves) return;
      if (drawable(o)) found.push({ own: o, above });
      for (const c of o.children) look(c, [...above, o]);
    };
    for (const c of scene.children) look(c, []);
    const joined = joinAlike(found, (f) => !this.apart(f, unmirrored));
    const items = joined.flatMap(({ own, above }): Item[] => {
      const many = own as THREE.InstancedMesh;
      const ball = many.isInstancedMesh ? ballOf(many) : undefined;
      const parts = ball && split(many, ball);
      return parts ? parts.map((some) => ({ own, above, some, ball: ballOf(many, some) })) : [{ own, above, ball }];
    });
    const all = [...items, ...this.squaresOf(items, unmirrored)];
    const timesOf = ({ own, some }: Item) => ((own as THREE.InstancedMesh).isInstancedMesh ? (some ?? (own as THREE.InstancedMesh)).count : 1);
    this.rows = new Float32Array(all.reduce((n, x) => n + timesOf(x), 0) * ROWS * 4);
    let from = 0;
    for (const item of all) {
      this.settle(item, from, timesOf(item), { first, mirrored: mirrored && ![item.own, ...item.above].some((o) => unmirrored.includes(o)) });
      from += timesOf(item);
    }
    this.heap?.stand(this.rows);
    for (const { own } of joined) {
      // it may hold others that move
      if (own.children.length) this.standIn(own);
      own.removeFromParent();
      this.kept.add(own);
    }
    for (const c of [...scene.children]) this.clear(c);
    scene.add(this.group);
  }

  /** What a thing is drawn as in each picture that shows it. */
  private drawnAs(own: THREE.Mesh, { first, mirrored, whole = false }: { first: boolean; mirrored: boolean; whole?: boolean }) {
    const { batches } = this;
    const { water } = (own.material as THREE.Material).userData;
    const { ends, levels, onLand, fineShadow } = own.userData;
    const as: Thing['as'] = VIEWS.map(() => undefined);
    as[View.Color] = batches.seen(own);
    if (mirrored && !water) as[View.Mirrored] = as[View.Color];
    if (own.castShadow) as[View.Sharp] = batches.casting(own);
    if (!fineShadow) as[View.Mid] = as[View.Wide] = as[View.Sharp];
    const near = !!ends && !(own as THREE.InstancedMesh).isInstancedMesh && solid(own) && !whole;
    if (first && near) as[View.First] = batches.far(own);
    // what grows on the land hides no more than that does
    if ((levels && !onLand) || near) as[View.Blocks] = batches.far(own);
    return as;
  }

  /** Put a thing in its cell, and say where it stands: at the places from `from` on. */
  private settle({ own, above, some, square, whole, ball: round }: Item, from: number, times: number, pictures: { first: boolean; mirrored: boolean }) {
    const g = measure(own.geometry);
    const many = own as THREE.InstancedMesh;
    const mat = own.material as THREE.MeshLambertMaterial;
    const count = g.index?.count ?? g.getAttribute('position').count;
    const ball = round ?? g.boundingSphere!.clone().applyMatrix4(own.matrixWorld);
    const box = many.isInstancedMesh ? ball.getBoundingBox(new THREE.Box3()) : boxOf(own);
    const cell = this.cellFor(ball, !!mat.userData.lies, whole || (!many.isInstancedMesh && count > HEAVY * 3) ? own : undefined);
    const thing: Thing = {
      own,
      above,
      all: many.isInstancedMesh ? many.count : undefined,
      ends: many.isInstancedMesh ? undefined : (own.userData.ends as Ends | undefined),
      levels: own.userData.levels as Levels | undefined,
      each: (own.userData.each as number | undefined) ?? (many.isInstancedMesh ? itemSize(many) : undefined),
      fades: (mat as unknown as { fog?: boolean }).fog !== false,
      count,
      scale: own.matrixWorld.getMaxScaleOnAxis(),
      ball,
      box,
      lit: !!(mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial,
      times,
      from,
      as: this.drawnAs(own, { ...pictures, whole }),
      slots: VIEWS.map(() => undefined),
      much: VIEWS.map(() => 0),
      hidden: { view: false, mirror: false },
      ...(square && { square, whole }),
    };
    if (mat.map) this.pictures.set(mat.map, [...(this.pictures.get(mat.map) ?? []), ball]);
    square?.cells.add(cell);
    stand(own, some, this.rows, from);
    cell.things.push(thing);
    cell.box.union(box);
  }

  /** Does something in it, or it in something, come and go, or not show in the water? */
  private apart({ own, above }: Found, unmirrored: (THREE.Object3D | undefined)[]) {
    return [own, ...above].some((o) => !o.visible || o.userData.nearOnly || unmirrored.includes(o));
  }

  /** Put what can be drawn as one from far off in squares, and make what's drawn then. */
  private squaresOf(items: Item[], unmirrored: (THREE.Object3D | undefined)[]): Item[] {
    const all = new Map<string, { item: Item; box: THREE.Box3 }[]>();
    for (const item of items) {
      const { own, some, ball } = item;
      if (!mergeable(own as THREE.InstancedMesh, some) || this.apart(item, unmirrored)) continue;
      const box = ball ? ball.getBoundingBox(new THREE.Box3()) : boxOf(own);
      const [wide, deep] = [box.max.x - box.min.x, box.max.z - box.min.z];
      if (Math.max(wide, deep) > SQUARE_M * 1.5) continue;
      const key = `${Math.floor((box.min.x + wide / 2) / SQUARE_M)} ${Math.floor((box.min.z + deep / 2) / SQUARE_M)}`;
      const had = all.get(key);
      if (had) had.push({ item, box });
      else all.set(key, [{ item, box }]);
    }
    const corners = new Corners();
    return [...all.values()].flatMap((those) => {
      const box = those.reduce((b, x) => b.union(x.box), new THREE.Box3());
      const own = those.length > 1 ? farMesh(those.flatMap(({ item }) => piecesOf(item.own, item.some)), box.getCenter(new THREE.Vector3()), corners) : null;
      if (!own) return [];
      const square: Square = { box, cells: new Set(), far: false, both: 0 };
      this.squares.push(square);
      this.kept.add(own);
      for (const { item } of those) item.square = square;
      return [{ own, above: [], square, whole: true }];
    });
  }

  private squares: Square[] = [];
  /** Which squares are drawn as one, seen from there? `jumped`: from one frame to the next. */
  private changeSquares(from: THREE.Vector3, jumped: boolean) {
    for (const s of this.squares) {
      const away = s.box.distanceToPoint(from);
      const far = away > (s.far ? NEAR_AGAIN_M : FAR_M);
      if (far !== s.far) [s.far, s.both] = [far, jumped ? this.frame : this.frame + BOTH];
      else if (s.both !== this.frame) continue;
      for (const c of s.cells) c.at = undefined;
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

  /** The cell for something there, or for that alone. */
  private cellFor({ center: { x, z }, radius }: THREE.Sphere, lies: boolean, alone?: THREE.Mesh) {
    const size = CELL_M * 2 ** Math.max(0, Math.ceil(Math.log2((2 * radius) / CELL_M)));
    const key = alone ? alone.uuid : `${size} ${Math.floor(x / size)} ${Math.floor(z / size)} ${lies}`;
    const cell = this.cells.get(key) ?? new Cell(lies);
    this.cells.set(key, cell);
    return cell;
  }

  /** Before each frame: see to it that what's near enough is drawn in enough detail, seen from `from`. */
  update(from: THREE.Vector3, sizes: Sizes) {
    const jumped = from.distanceTo(this.from) > ELSEWHERE_M;
    this.from.copy(from);
    this.frame++;
    this.changeSquares(from, jumped);
    // they're as good as constant, but only known once they've been drawn
    const { mid = 0, wide = 0 } = sizes;
    if (Math.abs(mid - this.shades.mid) > mid * 0.2 || Math.abs(wide - this.shades.wide) > wide * 0.2) {
      this.shades = { mid, wide };
      for (const cell of this.cells.values()) cell.at = undefined;
    }
    this.coming = jumped ? Infinity : BRING;
    // a shape that took more than there was for a frame has the next ones wait
    this.ahead = Math.min(AHEAD, this.ahead + AHEAD);
    let left = jumped ? Infinity : AT_ONCE;
    for (const cell of this.cells.values()) {
      const away = cell.box.distanceToPoint(from);
      // the further off, the less it matters how far exactly
      if (cell.at && cell.at.distanceTo(from) < 1 + away * 0.05) continue;
      if (left <= 0) break;
      left -= cell.things.length;
      this.fit(cell, from, sizes);
      (cell.at ??= new THREE.Vector3()).copy(from);
    }
  }

  /** Look at how much of everything in a cell is to be drawn. */
  private fit(cell: Cell, from: THREE.Vector3, sizes: Sizes) {
    const { stale } = cell;
    for (const t of cell.things) {
      const shows = t.own.visible && t.above.every((o) => o.visible);
      const away = Math.max(0, t.ball.center.distanceTo(from) - t.ball.radius);
      for (const v of LOOKED_AT) {
        if (!t.as[v]) continue;
        const now = t.much[v];
        // enough, and not far too much
        if (shows ? now >= this.need(t, v, away, away, sizes) && now <= this.need(t, v, away / FARTHER, away, sizes) : !now) continue;
        const next = shows ? this.need(t, v, away * NEARER, away, sizes) : 0;
        if (next === now) continue;
        t.much[v] = next;
        stale[v] = true;
        if (v === View.Color && t.as[View.Sharp]) {
          t.much[View.Sharp] = next;
          stale[View.Sharp] = true;
        }
      }
    }
    for (const v of VIEWS) if (stale[v]) {
        cell.some[v] = cell.things.some((t) => t.much[v]);
        if (cell.some[v]) this.busy[v].add(cell);
        else this.busy[v].delete(cell);
      }
  }

  /** How much of a thing `away` meters off there has to be in a picture, if it were `m` meters off. */
  private need(t: Thing, v: View, m: number, away: number, { view, mirror, hazeM = Infinity }: Sizes): number {
    const { square } = t;
    // is it drawn like this, or as part of its square?
    const turn = !square || square.far === !!t.whole || this.frame < square.both;
    const least = t.lit ? view.lit : view.least;
    switch (v) {
      case View.Color:
        return turn ? upTo(t, m, least, hazeM) : 0;
      case View.Mirrored:
        return turn && mirror ? upTo(t, m, t.lit ? mirror.lit : mirror.least, hazeM) : 0;
      // up close, whatever is as big as it would have to be a few meters away
      case View.First:
        return away < FIRST_M ? upTo(t, Math.max(m, 10), view.least * BIG, hazeM) : 0;
      case View.Blocks:
        return t.levels ? levelFor(t.levels, m, view.least * COARSER) : away < BLOCKS_M ? upTo(t, Math.max(m, 10), view.least * BIG, hazeM) : 0;
      default: {
        // the sun is as far from everything, and what's too small for you to see needs no shadow either
        const shade = v === View.Mid ? this.shades.mid : this.shades.wide;
        return shade ? Math.min(upTo(t, m, least, hazeM), upTo(t, 1, shade, hazeM)) : 0;
      }
    }
  }

  /** What there is to draw of a cell in a picture: the graphics card has its shapes. */
  private drawsOf(cell: Cell, v: View) {
    const draws = cell.draws[v];
    if (!cell.stale[v]) return draws;
    cell.stale[v] = false;
    draws.length = 0;
    for (const t of cell.things) {
      const much = t.much[v];
      if (!much || (v === View.Sharp && !t.own.castShadow)) continue;
      const shape = this.heap!.shape(t.own.geometry);
      const level = t.levels?.[much - 1];
      draws.push({ of: t, slot: (t.slots[v] ??= this.slots.of(t.as[v]!, shape)), count: level?.count ?? much, times: t.times, first: shape.first + (level?.start ?? 0), base: shape.base, from: t.from });
    }
    return draws;
  }

  /** Give the graphics card all the shapes of a cell there's something to draw of. How many bytes was that? */
  private bring(cell: Cell) {
    const heap = this.heap!;
    let bytes = 0;
    for (const { own, much } of cell.things) {
      if (heap.has(own.geometry) || !much.some((n) => n)) continue;
      const { index, attributes } = own.geometry;
      bytes += index?.array.byteLength ?? 0;
      for (const a of Object.values(attributes)) bytes += a.array.byteLength;
      heap.shape(own.geometry);
    }
    cell.there = true;
    return bytes;
  }

  /** what three.js hasn't been shown yet, for each kind of picture: one of each kind of thing, the nearest first, and all the rest, the nearest last */
  private kinds = forEachWho((): Batch[] => []);
  private rest = forEachWho((): Batch[] => []);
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
  private introduce(as: Thing['as']) {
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
    const things = [...this.cells.values()].flatMap((c) => c.things).map((t) => ({ t, away: t.ball.center.distanceTo(from) - t.ball.radius })).sort((a, b) => a.away - b.away);
    for (const { t } of things) this.introduce(t.as);
    for (const who of WHO) {
      const all = new Set(things.flatMap(({ t: { as } }) => SHOWS[who].flatMap((v) => as[v] ?? [])));
      for (const b of this.kinds[who]) all.delete(b);
      this.rest[who] = [...all].reverse();
    }
    const mirrors = things.some(({ t: { as } }) => as[View.Mirrored]);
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

  /**
   * Before each frame: on to the next, or to the next way of seeing the same. One a frame while riding, so that what they
   * take doesn't pile up; `together`, several and in every way at once, while nobody is looking yet.
   */
  rehearse(scene: THREE.Scene, together = false) {
    const n = together ? TOGETHER : 1;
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

  /** what has a picture on it, and where that is */
  private pictures = new Map<THREE.Texture, THREE.Sphere[]>();
  /** Give the graphics card the nearest picture it doesn't have yet, painted for it if need be, if there's one within `reach` (m): a big sign takes a moment. Was there any? */
  paintAhead(renderer: { initTexture(t: THREE.Texture): void }, reach: number) {
    let next: THREE.Texture | undefined;
    let least = reach;
    for (const [map, balls] of this.pictures)
      for (const { center, radius } of balls) {
        const away = center.distanceTo(this.from) - radius;
        if (away < least) [next, least] = [map, away];
      }
    if (!next) return false;
    this.pictures.delete(next);
    renderer.initTexture(next);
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
    if (!this.heap || (this.coming <= 0 && cell.box.distanceToPoint(this.from) > NEAR_M)) return false;
    this.coming -= this.bring(cell);
    return true;
  }

  /** What was last seen to be in the way, if anything is known, and which look that was. */
  glance?: { glance: Glance; version: number };
  /** Is all of this cell hidden? Then what's in it may as well be handed over for when it no longer is. If not, which of it is? */
  private judge(cell: Cell, as: 'view' | 'mirror') {
    const { glance } = this;
    const hidden = cell.hidden[as];
    if (!glance) return (hidden.some = false);
    if (hidden.judged !== glance.version) {
      hidden.judged = glance.version;
      const hides = (box: THREE.Box3) => glance.glance.hides(box, as === 'mirror');
      hidden.all = hidden.some = hides(cell.box);
      if (!hidden.all) {
        hidden.all = true;
        for (const t of cell.things) {
          if (!t.much[SHOWN[as]]) continue;
          if ((t.hidden[as] = hides(t.box))) hidden.some = true;
          else hidden.all = false;
        }
      }
    }
    if (hidden.all && !cell.there && this.ahead > 0 && this.heap) this.ahead -= this.bring(cell);
    return hidden.all;
  }

  /** The nearest cell that hasn't been in view yet: round the next corner, most likely. */
  private nearestNew() {
    let best: Cell | undefined;
    let least = AHEAD_M;
    for (const cell of this.busy[View.Color]) {
      if (cell.there) continue;
      const away = cell.box.distanceToPoint(this.from);
      if (away < least) [best, least] = [cell, away];
    }
    return best;
  }

  /** What a camera has in view from now on. */
  private lookFrom(camera: THREE.Camera) {
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
  }
  /** Add what's in view of all that. `as`: leave out what's hidden from there as well. */
  private pick(all: Drawn[], to: Draw[], whole: boolean, as?: 'view' | 'mirror') {
    for (const d of all) if ((whole || this.frustum.intersectsBox(d.of.box)) && !(as && d.of.hidden[as])) to.push(d);
  }

  /** Before anything is drawn from a camera: put together what it sees. */
  seenBy(camera: THREE.Camera, as: Seer) {
    for (const g of this.guests) g.mesh.visible = this.together ? g.as.includes(as) : g.as.at(-1) === as;
    this.lookFrom(camera);
    const which = SHOWN[as];
    const looks = as === 'view' || as === 'mirror' ? as : undefined;
    const runs = this.group.for(camera);
    const [before, seen, after] = runs.parts;
    before.length = seen.length = after.length = 0;
    // most have nothing in them that's big enough to be seen from here
    for (const cell of this.busy[which]) {
      const inView = sees(this.frustum, cell.box);
      if (!inView || (looks && this.judge(cell, looks)) || !this.admit(cell)) continue;
      const whole = inView > 1;
      const hidden = looks && cell.hidden[looks].some ? looks : undefined;
      if (as === 'view' && cell.some[View.First]) this.pick(this.drawsOf(cell, View.First), before, whole, hidden);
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
      runs.coming.push(...(now.length ? now : this.rest[as].splice(-1)));
    }
  }

  /** What may stand in the way of others in the view of `camera`, for a picture from `by` (hidden.ts). */
  standing(camera: THREE.Camera, by: THREE.Camera) {
    this.lookFrom(camera);
    const runs = this.blocks.for(by);
    const [, all] = runs.parts;
    all.length = 0;
    for (const cell of this.busy[View.Blocks]) {
      const inView = sees(this.frustum, cell.box);
      if (inView && this.admit(cell)) this.pick(this.drawsOf(cell, View.Blocks), all, inView > 1);
    }
    runs.lay();
  }

  /** Have three.js draw it all anew: something's changed about how it's drawn. */
  again() {
    for (const who of WHO) this.known[who].clear();
    this.group.again();
    this.blocks.again();
  }

  /** Whether each thing casts a shadow may have changed. */
  recast() {
    for (const cell of this.cells.values()) cell.stale[View.Sharp] = true;
    this.again();
  }

  /** For checking: what has moved after all, and so stands still where it shouldn't. */
  astray() {
    const out: THREE.Mesh[] = [];
    for (const { things } of this.cells.values())
      for (const { own, above, all, times, from } of things) {
        const at = new THREE.Matrix4();
        for (const o of [...above, own]) {
          o.updateMatrix();
          at.multiply(o.matrix);
        }
        const many = own as THREE.InstancedMesh;
        if (many.isInstancedMesh && many.count !== all) out.push(own);
        // of those that were split up, it isn't known which this is
        if (many.isInstancedMesh && times !== all) continue;
        if (many.isInstancedMesh) at.multiply(new THREE.Matrix4().fromArray(many.instanceMatrix.array));
        const was = this.rows.subarray(from * ROWS * 4);
        if (Array.from({ length: 12 }, (_, k) => at.elements[(k % 4) * 4 + (k >> 2)]).some((x, k) => Math.abs(x - was[k]) > 0.002)) out.push(own);
      }
    return out;
  }

  /** the materials and shapes in `kept` are the world's to throw away */
  dispose() {
    this.batches.dispose();
    this.heap?.dispose();
  }
}

/** Is a box in view: 0 not at all, 1 perhaps, 2 all of it. */
function sees({ planes }: THREE.Frustum, { min, max }: THREE.Box3) {
  let all = 2;
  for (const { normal: { x, y, z }, constant } of planes) {
    // how far the nearest and the farthest of its corners are on the inside
    if ((x > 0 ? max.x : min.x) * x + (y > 0 ? max.y : min.y) * y + (z > 0 ? max.z : min.z) * z + constant < 0) return 0;
    if ((x > 0 ? min.x : max.x) * x + (y > 0 ? min.y : max.y) * y + (z > 0 ? min.z : max.z) * z + constant < 0) all = 1;
  }
  return all;
}

/** How much of a thing to draw from `m` meters off, with nothing left out that's bigger than `least` for each meter: see `much`. */
function upTo(t: Thing, m: number, least: number, hazeM: number) {
  const hazy = t.fades && m > hazeM ? HAZY : 1;
  if (t.levels) return levelFor(t.levels, m, least * hazy);
  const small = m * least * hazy;
  if (t.each !== undefined) return t.each < small ? 0 : t.count;
  return t.ends ? (endFor(t.ends, small / t.scale) ?? t.count) : t.count;
}
