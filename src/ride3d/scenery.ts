/**
 * Scenery that stays where it is. Telling the graphics card to draw something takes a few steps each time, and a town has
 * hundreds of things in it, drawn again for every shadow and reflection. So the land is split into cells, and the steps
 * for everything in one are recorded once (three.js's BundleGroup) and played back every frame. A cell is recorded again
 * only when what's to be drawn in it changes: how small a part of a house shows, or whether a thing is near enough at all.
 */
import * as THREE from 'three/webgpu';
import type { Seer } from './crowd';
import type { Glance } from './hidden';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Corners, FAR_M, farMesh, mergeable, NEAR_AGAIN_M, piecesOf, SQUARE_M } from './far';
import { endFor, FIRST_M, itemSize, levelFor, solid, BIG, type Ends, type Levels } from './farParts';
import { forgetful, measure } from './slim';

/** the smallest cells are this big, and things too big for them go in bigger ones (m) */
const CELL_M = 140;
/** things with more triangles than this get a cell to themselves, so they're only drawn when they're in view */
const HEAVY = 10_000;
/** many of the same that stand further apart than a few cells, as the stones along a whole road do, are split into squares (m) */
const SPLIT_M = 560;
/** roads and the like are joined over squares this big (m) */
const JOINED_M = 2240;
/** detail is recorded for this much nearer than it is, and again once that's this much nearer than it need be */
const NEARER = 0.85;
const FARTHER = 1.6;
/** once this many things have been recorded in a frame, the other cells wait for the next, unless you've been put somewhere else; big ones count for more */
const AT_ONCE = 60;
/** so many kinds are rehearsed together before you set off */
const TOGETHER = 6;
const BIG_ONE = 6000;
/** the same goes for cells that come into view, as those by a lake do all at once in its reflection, but not for any this near (m) */
const NEAR_M = 80;
const ELSEWHERE_M = 15;
/** what's hidden, or this near but not in view yet (m), is recorded too, so that it's ready once it shows: this many things a frame */
const AHEAD = 6;
const AHEAD_M = 500;
/** what was recorded of a cell is let go once nobody has had it in view for so many frames and it's this far off (m), so many cells a frame */
const LET_GO_FRAMES = 900;
const LET_GO_M = 700;
const LET_GO = 2;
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

/** what stands in a square is drawn both ways for this many frames when it goes from one to the other, as the new way takes some to get ready */
const BOTH = 90;

interface Part {
  mesh: THREE.Mesh;
  /** the number of its corners to draw as recorded, and at most; for the ground, which of its levels, from 1 */
  drawn: number;
}
interface Thing {
  /** what it was made as, which isn't in the scene any more, and what that was in: those say if it's to be seen */
  own: THREE.Mesh;
  above: THREE.Object3D[];
  /** many of the same: which of them, if they're split up, and how many there were in all */
  some?: Some;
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
  color: Part;
  /** its largest parts, drawn before anything else, only for how far off they are (farParts.ts), and what the water shows of it: both only once there's something to draw, which for most is never */
  first?: Part;
  mirrored?: Part;
  /** and what's in the wider pictures of the sun's shadows */
  mid?: Part;
  wide?: Part;
  /** and what of it stands in the way of others (hidden.ts) */
  blocks?: Part;
  can: Record<View, boolean>;
  /** the square it's in, which from far off is drawn as one, and whether it's that one (far.ts) */
  square?: Square;
  whole?: boolean;
}
/** A piece of the land, and all that stands in it that can be drawn as one. */
interface Square {
  box: THREE.Box3;
  cells: Set<Cell>;
  far: boolean;
  /** until when it's drawn both ways, in frames */
  both: number;
}
/** the same cell as the camera sees it, and the sun up close; what's drawn of it before anything else; as the water sees it; as the sun does further off; and what of it hides others */
const VIEWS = ['color', 'first', 'mirrored', 'mid', 'wide', 'blocks'] as const;
type View = (typeof VIEWS)[number];
/** what each who looks at it is shown */
const SHOWN: Record<Seer, View> = { view: 'color', mirror: 'mirrored', sharp: 'color', mid: 'mid', wide: 'wide' };
const forEachView = <T>(make: (v: View) => T) => Object.fromEntries(VIEWS.map((v) => [v, make(v)])) as Record<View, T>;

class Cell {
  /** `lies`: all in it lies on the land and lets it show through, so it's drawn after the other cells */
  constructor(readonly lies: boolean) {}
  readonly box = new THREE.Box3();
  readonly things: Thing[] = [];
  /** how much work it is to record */
  work = 0;
  readonly groups = forEachView(() => new THREE.BundleGroup());
  /** where the camera was when its detail was last looked at */
  at?: THREE.Vector3;
  /** is anything left to draw in each? */
  readonly some = forEachView((v) => v === 'color');
  /** what each camera was last shown of it, and in which frame */
  readonly shown = new Map<THREE.Camera, { version: number; frame: number }>();
  /** the last frame in which someone had it in view, if it has been since it was let go */
  inView?: number;
  /** is it hidden from you, and in the water, and by which glance (hidden.ts)? */
  readonly hidden = { view: { yes: false, judged: -1 }, mirror: { yes: false, judged: -1 } };
}

const drawable = (o: THREE.Object3D): o is THREE.Mesh => {
  const { isMesh, material } = o as THREE.Mesh;
  return !!isMesh && !Array.isArray(material) && (!material.transparent || material.userData.lies) && !material.userData.lively;
};

/** The same mesh, but with its own say in how much of it is drawn. */
function copyOf(own: THREE.Mesh, some?: Some, mat = own.material as THREE.Material, only?: string[]) {
  const from = own.geometry;
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(from.attributes)) if (!only || only.includes(name)) g.setAttribute(name, a as THREE.BufferAttribute);
  g.setIndex(from.index);
  g.boundingSphere = from.boundingSphere;
  g.setDrawRange(from.drawRange.start, from.drawRange.count);
  const many = own as THREE.InstancedMesh;
  const o = many.isInstancedMesh ? new THREE.InstancedMesh(g, mat, 0) : new THREE.Mesh(g, mat);
  if (many.isInstancedMesh) Object.assign(o, { instanceMatrix: many.instanceMatrix, instanceColor: many.instanceColor, count: many.count }, some);
  o.matrixWorld.copy(own.matrixWorld);
  o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
  Object.assign(o, { castShadow: own.castShadow, receiveShadow: own.receiveShadow, renderOrder: own.renderOrder, frustumCulled: false });
  return o;
}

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
  // how many there's room for is part of the shader, so to share one, all have the same
  const room = 2 ** Math.ceil(Math.log2(Math.max(...[...squares.values()].map((s) => s.length))));
  const pick = (a: THREE.InstancedBufferAttribute, square: number[]) => {
    const to = new Float32Array(room * a.itemSize);
    square.forEach((i, k) => {
      for (let j = 0; j < a.itemSize; j++) to[k * a.itemSize + j] = a.array[i * a.itemSize + j];
    });
    return new THREE.InstancedBufferAttribute(to, a.itemSize);
  };
  return [...squares.values()].map((square) => ({ instanceMatrix: pick(at, square), instanceColor: color && pick(color, square), count: square.length }));
}

/** Room for one of many, to draw it the same way: those that are only worked out once they're near (late.ts) take a lot of it. */
function few({ isInstancedMesh, instanceColor }: THREE.InstancedMesh): Some | undefined {
  if (!isInstancedMesh) return;
  const room = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(size), size);
  return { instanceMatrix: room(16), instanceColor: instanceColor && room(3), count: 1 };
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

/** All that makes a thing's shader, or the way it's drawn, differ from another's. */
export function kindOf(own: THREE.Mesh, mirrored: boolean, { instanceMatrix, instanceColor } = own as THREE.InstancedMesh as Partial<Some>) {
  const mat = own.material as THREE.Material;
  const looks = Object.entries(mat).flatMap(([k, v]) => {
    if (['uuid', 'id', 'name', 'version', '_listeners'].includes(k)) return [];
    if (typeof v === 'boolean' || typeof v === 'string') return `${k} ${v}`;
    // whether there's any, but for the few that say how
    if (typeof v === 'number') return `${k} ${/side|blend|depthFunc|stencil|polygon/i.test(k) ? v : v > 0}`;
    if (v?.isTexture) return `${k} ${v.colorSpace} ${v.type} ${v.format} ${v.isDataTexture} ${v.isCanvasTexture}`;
    return v?.isNode ? `${k} ${v.uuid}` : [];
  });
  const shape = Object.entries(own.geometry.attributes).map(([name, a]) => `${name} ${a.array.constructor.name} ${a.itemSize} ${a.normalized}`);
  return [mat.type, mat.customProgramCacheKey(), own.receiveShadow, own.castShadow, !!instanceMatrix, !!instanceColor, mirrored, ...looks.sort(), ...shape.sort()].join();
}

/** Mark something as moving: it isn't recorded, nor is anything in it. */
export function moves<O extends THREE.Object3D>(o: O) {
  o.userData.moves = true;
  return o;
}

/** A ball round all of them, in the world. */
function ballOf(many: THREE.InstancedMesh) {
  measure(many.geometry);
  many.computeBoundingSphere();
  return many.boundingSphere!.clone().applyMatrix4(many.matrixWorld);
}

/** A box round a mesh, in the world. */
function boxOf({ geometry, matrixWorld }: THREE.Mesh) {
  return measure(geometry).boundingBox!.clone().applyMatrix4(matrixWorld);
}

export class Scenery {
  /** what's drawn, as whoever's looking now sees it (seenBy) */
  readonly group = new THREE.Group();
  /** what was in the scene before, whose materials and shapes are still in use */
  readonly kept = new THREE.Group();
  private cells = new Map<string, Cell>();
  /** those with anything to draw in them */
  private busy = forEachView(() => new Set<Cell>());
  private from = new THREE.Vector3(Infinity, 0, 0);
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();
  private depths = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map((side) => new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));

  constructor() {
    // it's all in its place already
    this.group.updateMatrixWorld = () => {};
  }

  /** Take everything that keeps still out of `scene`, but for what's in `moving`. What's in `unmirrored` doesn't show in the water. */
  take(scene: THREE.Scene, moving: (THREE.Object3D | undefined)[], unmirrored: (THREE.Object3D | undefined)[], { first, mirrored }: { first: boolean; mirrored: boolean }) {
    scene.updateMatrixWorld();
    const found: { own: THREE.Mesh; above: THREE.Object3D[] }[] = [];
    const look = (o: THREE.Object3D, above: THREE.Object3D[]) => {
      if (moving.includes(o) || o.userData.moves) return;
      if (drawable(o)) found.push({ own: o, above });
      for (const c of o.children) look(c, [...above, o]);
    };
    for (const c of scene.children) look(c, []);
    const joined = joinAlike(found, (f) => !this.apart(f, unmirrored));
    const items = joined.flatMap(({ own, above }): Item[] => {
      const many = own as THREE.InstancedMesh;
      const ball = many.isInstancedMesh ? ballOf(many) : undefined;
      const parts = ball && split(many, ball);
      return parts ? parts.map((some) => ({ own, above, some, ball: ballOf(copyOf(own, some) as THREE.InstancedMesh) })) : [{ own, above, ball }];
    });
    const wholes = this.squaresOf(items, unmirrored);
    for (const { own, above, some, square, whole, ball: round } of [...items, ...wholes]) {
      const g = measure(own.geometry);
      const many = own as THREE.InstancedMesh;
      const mat = own.material as THREE.MeshLambertMaterial;
      const each = (own.userData.each as number | undefined) ?? (many.isInstancedMesh ? itemSize(many) : undefined);
      const shades = own.castShadow && !own.userData.fineShadow;
      const count = g.index?.count ?? g.getAttribute('position').count;
      const mesh = copyOf(own, some);
      const ball = round ?? g.boundingSphere!.clone().applyMatrix4(own.matrixWorld);
      const box = many.isInstancedMesh ? ball.getBoundingBox(new THREE.Box3()) : boxOf(own);
      const cell = this.cellFor(ball, !!mat.userData.lies, whole || (!many.isInstancedMesh && count > HEAVY * 3) ? own : undefined);
      const thing: Thing = {
        own,
        above,
        some,
        all: many.isInstancedMesh ? many.count : undefined,
        ends: many.isInstancedMesh ? undefined : (own.userData.ends as Ends | undefined),
        levels: own.userData.levels as Levels | undefined,
        each,
        fades: (mat as unknown as { fog?: boolean }).fog !== false,
        count,
        scale: own.matrixWorld.getMaxScaleOnAxis(),
        ball,
        box,
        lit: !!(mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial,
        color: { mesh, drawn: -1 },
        can: { color: true, first: false, mirrored: mirrored && !mat.userData.water && ![own, ...above].some((o) => unmirrored.includes(o)), mid: shades, wide: shades, blocks: false },
      };
      const near = !!thing.ends && solid(own) && !whole;
      // what grows on the land hides no more than that does
      thing.can.blocks = (!!thing.levels && !own.userData.onLand) || near;
      thing.can.first = first && near;
      if (mat.map) this.pictures.set(mat.map, [...(this.pictures.get(mat.map) ?? []), ball]);
      if (square) {
        Object.assign(thing, { square, whole });
        square.cells.add(cell);
      }
      cell.groups.color.add(thing.color.mesh);
      cell.things.push(thing);
      cell.work += 1 + count / BIG_ONE;
      cell.box.union(box);
    }
    for (const { own } of joined) {
      // it may hold others that move
      if (own.children.length) this.standIn(own);
      own.removeFromParent();
      this.kept.add(own);
    }
    for (const c of [...scene.children]) this.clear(c);
    // what's drawn first goes before everything else
    for (const v of ['first', 'color', 'mirrored', 'mid', 'wide'] as const) for (const c of this.cells.values()) if (c.things.some((t) => t.can[v])) this.group.add(c.groups[v]);
    scene.add(this.group);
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
  update(from: THREE.Vector3, sizes: { view: Smallest; mirror?: Smallest; /** how big a part has to be to cast a shadow in the wider pictures (m), if there are any */ mid?: number; wide?: number; /** how far off the haze hides everything but outlines (m) */ hazeM?: number }) {
    let left = from.distanceTo(this.from) > ELSEWHERE_M ? Infinity : AT_ONCE;
    this.from.copy(from);
    this.frame++;
    this.changeSquares(from, left === Infinity);
    // they're as good as constant, but only known once they've been drawn
    const { mid = 0, wide = 0 } = sizes;
    if (Math.abs(mid - this.shades.mid) > mid * 0.2 || Math.abs(wide - this.shades.wide) > wide * 0.2) {
      this.shades = { mid, wide };
      for (const cell of this.cells.values()) cell.at = undefined;
    }
    this.coming = left;
    // a cell that took more than there was for a frame has the next ones wait
    this.ahead = Math.min(AHEAD, this.ahead + AHEAD);
    let letGo = LET_GO;
    for (const cell of this.cells.values()) {
      const away = cell.box.distanceToPoint(from);
      if (cell.inView !== undefined && away > LET_GO_M && this.frame - cell.inView > LET_GO_FRAMES && letGo-- > 0) this.letGo(cell);
      // the further off, the less it matters how far exactly
      if (cell.at && cell.at.distanceTo(from) < 1 + away * 0.05) continue;
      if (left <= 0) break;
      if (this.fit(cell, from, sizes)) left -= cell.work;
      (cell.at ??= new THREE.Vector3()).copy(from);
    }
  }

  /** Record a cell again if it has to be. */
  private fit(cell: Cell, from: THREE.Vector3, { view, mirror, hazeM = Infinity }: { view: Smallest; mirror?: Smallest; hazeM?: number }) {
    const stale = forEachView(() => false);
    for (const t of cell.things) {
      const seen = t.own.visible && t.above.every((o) => o.visible);
      const away = Math.max(0, t.ball.center.distanceTo(from) - t.ball.radius);
      const { square } = t;
      const turn = !square || square.far === !!t.whole || this.frame < square.both;
      /** how much of it to draw with nothing left out that's bigger than `least` for each meter off */
      const upTo = (m: number, least: number) => {
        if (!seen) return 0;
        const hazy = t.fades && m > hazeM ? HAZY : 1;
        if (t.levels) return levelFor(t.levels, m, least * hazy);
        const small = m * least * hazy;
        if (t.each !== undefined) return t.each < small ? 0 : t.count;
        return t.ends ? (endFor(t.ends, small / t.scale) ?? t.count) : t.count;
      };
      const set = (which: View, much: (m: number) => number) => {
        if (!t.can[which]) return;
        const part = t[which] ?? (much(away * NEARER) ? this.another(cell, t, which) : undefined);
        if (!part) return;
        // enough, and not far too much
        if (part.drawn >= much(away) && part.drawn <= much(away / FARTHER)) return;
        const drawn = much(away * NEARER);
        if (drawn === part.drawn) return;
        part.drawn = drawn;
        const level = drawn ? t.levels?.[drawn - 1] : undefined;
        if (level) part.mesh.geometry.setDrawRange(level.start, level.count);
        else part.mesh.geometry.setDrawRange(0, drawn);
        part.mesh.visible = (level?.count ?? drawn) > 0;
        stale[which] = true;
      };
      const least = (s: Smallest) => (t.lit ? s.lit : s.least);
      set('color', (m) => (turn ? upTo(m, least(view)) : 0));
      // up close, whatever is as big as it would have to be a few meters away
      set('first', (m) => (away < FIRST_M ? upTo(Math.max(m, 10), view.least * BIG) : 0));
      set('blocks', (m) => (t.levels ? (seen ? levelFor(t.levels, m, view.least * COARSER) : 0) : away < BLOCKS_M ? upTo(Math.max(m, 10), view.least * BIG) : 0));
      if (mirror) set('mirrored', (m) => (turn ? upTo(m, least(mirror)) : 0));
      // the sun is as far from everything, and what's too small for you to see needs no shadow either
      for (const v of ['mid', 'wide'] as const) if (this.shades[v]) set(v, (m) => Math.min(upTo(m, least(view)), upTo(1, this.shades[v])));
    }
    for (const v of VIEWS)
      if (stale[v]) {
        cell.groups[v].needsUpdate = true;
        cell.some[v] = cell.things.some((t) => t[v]?.mesh.visible);
        if (cell.some[v]) this.busy[v].add(cell);
        else this.busy[v].delete(cell);
      }
    return VIEWS.some((v) => stale[v]);
  }

  /**
   * Forget how a cell was recorded, until it's next in view. For every thing in every picture three.js keeps some objects
   * here and a few buffers on the graphics card, small ones, but there are tens of thousands of them once you've been all
   * over the world: the more there are, the longer the browser takes to clear away what's no longer used, and the picture
   * hitches every time. The shapes themselves stay.
   */
  private letGo(cell: Cell) {
    cell.inView = undefined;
    cell.shown.clear();
    for (const v of VIEWS) {
      for (const t of cell.things) (t[v]?.mesh as THREE.Object3D<THREE.Object3DEventMap & { dispose: object }> | undefined)?.dispatchEvent({ type: 'dispose' });
      // what was recorded goes by the group, for as long as there is one
      const { children } = cell.groups[v];
      cell.groups[v] = new THREE.BundleGroup();
      for (const mesh of [...children]) cell.groups[v].add(mesh);
    }
  }

  private bareFor(own: THREE.Mesh) {
    return this.depths.find((d) => d.side === (own.material as THREE.Material).side);
  }
  private copyFor(own: THREE.Mesh, some?: Some, bare?: THREE.Material) {
    if (!bare) return copyOf(own, some);
    return Object.assign(copyOf(own, some, bare, ['position']), { castShadow: false });
  }

  /** One more copy of a thing, for what's drawn of it first or in the water. */
  private another(cell: Cell, t: Thing, which: View) {
    const { own } = t;
    const bare = which === 'first' || which === 'blocks';
    const mesh = this.copyFor(own, t.some, bare ? this.bareFor(own) : undefined);
    cell.groups[which].add(mesh);
    return (t[which] = { mesh, drawn: -1 });
  }

  /** one of each kind of thing, that hasn't been rehearsed yet; the last is the next */
  private strange: { own: THREE.Mesh; some?: Some; mirrored: boolean; /** what it's drawn with for how far off it is alone */ bare?: THREE.Material }[] = [];
  /** those, and how each is still to be seen: the last is now, or all at once */
  private guests: { mesh: THREE.Mesh; as: Seer[] }[] = [];
  private together = false;

  /**
   * The first of a new kind of thing holds up the picture while three.js works out how it's drawn, and you'd come upon
   * several at a time. So one of each is drawn before you set off, a single triangle of it: those near `from` first. A kind
   * is all that share a shader: there are some fifty, for thousands of things. `moving` is what else there is, but recorded scenery.
   */
  startRehearsing(from: THREE.Vector3, moving: (THREE.Object3D | undefined)[] = [], unmirrored: (THREE.Object3D | undefined)[] = []) {
    const kinds = new Map<string, { t: Scenery['strange'][number]; away: number }>();
    const add = (t: Scenery['strange'][number], away: number) => {
      const kind = t.bare ? `${t.bare.side}` : kindOf(t.own, t.mirrored, t.some);
      const had = kinds.get(kind);
      if (!had || away < had.away) kinds.set(kind, { t, away });
    };
    const mirrors = [...this.cells.values()].some((c) => c.things.some((t) => t.can.mirrored));
    for (const { things } of this.cells.values()) for (const { own, some, can, ball } of things) {
      const away = ball.center.distanceTo(from) - ball.radius;
      add({ own, some, mirrored: can.mirrored }, away);
      if (can.first) add({ own, some, mirrored: false, bare: this.bareFor(own) }, away);
    }
    for (const top of moving)
      top?.traverse((o) => {
        const own = o as THREE.Mesh;
        if (own.isMesh && !Array.isArray(own.material)) add({ own, some: few(own as THREE.InstancedMesh), mirrored: mirrors && !own.material.userData.water && !within(o, unmirrored) }, Infinity);
      });
    this.strange = [...kinds.values()].sort((a, b) => (a.away === b.away ? 0 : b.away - a.away)).map(({ t }) => t);
  }

  /** Is there any left? */
  get rehearsing() {
    return this.strange.length + this.guests.length > 0;
  }

  /**
   * Before each frame: on to the next, or to the next way of seeing the same. One a frame while riding, so that what they
   * take doesn't pile up; `together`, several and in every way at once, while nobody is looking yet.
   */
  rehearse(scene: THREE.Scene, together = false) {
    for (const g of this.guests) {
      if (this.together) g.as = [];
      else g.as.pop();
      if (!g.as.length) g.mesh.removeFromParent();
    }
    this.guests = this.guests.filter((g) => g.as.length);
    if (this.guests.length) return;
    this.together = together;
    for (const { own, some, mirrored, bare } of this.strange.splice(together ? -TOGETHER : -1).reverse()) {
      const mesh = this.copyFor(own, some, bare);
      mesh.geometry.setDrawRange(0, 3);
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).count = 1;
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
  /** how many more things may come into view in this frame */
  private coming = Infinity;
  /** Can a cell that this camera sees be shown to it now, or is there too much to record already? */
  private admit(cell: Cell, camera: THREE.Camera, { version }: { version: number }) {
    let was = cell.shown.get(camera);
    if (!was) cell.shown.set(camera, (was = { version: -1, frame: -2 }));
    if (was.version !== version && was.frame < this.frame - 1) {
      if (this.coming <= 0 && cell.box.distanceToPoint(this.from) > NEAR_M) return false;
      this.coming -= cell.work;
    }
    [was.version, was.frame] = [version, this.frame];
    return true;
  }

  /** What may stand in the way of others, for hidden.ts: `standing` says which of it is in view. */
  readonly blocks = Object.assign(new THREE.Group(), { updateMatrixWorld: () => {} });
  standing(camera: THREE.Camera) {
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
    this.blocks.children = [...this.busy.blocks].filter((c) => this.sees(c)).map((c) => c.groups.blocks);
  }

  /** Is it in the view of whoever's looking now? */
  private sees(cell: Cell) {
    if (!this.frustum.intersectsBox(cell.box)) return false;
    cell.inView = this.frame;
    return true;
  }

  /** What was last seen to be in the way, if anything is known, and which look that was. */
  glance?: { glance: Glance; version: number };
  /** how many more hidden things may be recorded in this frame */
  private ahead = 0;
  /** Is this cell hidden, and ready for when it no longer is? */
  private passOver(cell: Cell, camera: THREE.Camera, as: 'view' | 'mirror') {
    const { glance } = this;
    if (!glance) return false;
    const which = SHOWN[as];
    const hidden = cell.hidden[as];
    if (hidden.judged !== glance.version) {
      hidden.judged = glance.version;
      const hides = (box: THREE.Box3) => glance.glance.hides(box, as === 'mirror');
      hidden.yes = hides(cell.box) || cell.things.every((t) => !t[which]?.mesh.visible || hides(t.box));
    }
    if (!hidden.yes) return false;
    if (this.ahead <= 0 || cell.shown.get(camera)?.version === cell.groups[which].version) return true;
    this.ahead -= cell.work;
    return false;
  }

  /** The nearest cell that this camera has never been shown, as it hasn't been in view: round the next corner, most likely. */
  private nearestNew(camera: THREE.Camera) {
    let best: Cell | undefined;
    let least = AHEAD_M;
    for (const cell of this.busy.color) {
      if (cell.shown.has(camera)) continue;
      const away = cell.box.distanceToPoint(this.from);
      if (away < least) [best, least] = [cell, away];
    }
    return best;
  }

  /** Before anything is drawn from a camera: leave out the cells it doesn't see. */
  seenBy(camera: THREE.Camera, as: Seer) {
    for (const g of this.guests) g.mesh.visible = this.together ? g.as.includes(as) : g.as.at(-1) === as;
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
    const which = SHOWN[as];
    const [before, seen, after]: THREE.Object3D[][] = [[], [], []];
    // most have nothing in them that's big enough to be seen from here
    for (const cell of this.busy[which]) {
      const { groups, some } = cell;
      if (!this.sees(cell) || ((as === 'view' || as === 'mirror') && this.passOver(cell, camera, as)) || !this.admit(cell, camera, groups[which])) continue;
      if (as === 'view' && some.first) before.push(groups.first);
      (cell.lies ? after : seen).push(groups[which]);
    }
    if (as === 'view' && this.glance && this.ahead > 0 && this.coming >= AT_ONCE) {
      const next = this.nearestNew(camera);
      if (next) {
        this.ahead -= next.work;
        next.shown.set(camera, { version: next.groups.color.version, frame: -2 });
        next.inView = this.frame;
        if (next.some.first) before.push(next.groups.first);
        (next.lies ? after : seen).push(next.groups.color);
      }
    }
    // three.js looks through all there is for every picture, seen or not, so that's all it gets. What's drawn first goes before everything else
    this.group.children = [...before, ...seen, ...after];
  }

  /** Record it all again: something's changed about how it's drawn. */
  again() {
    for (const { groups } of this.cells.values()) for (const v of VIEWS) groups[v].needsUpdate = true;
  }

  /** Whether each thing casts a shadow may have changed. */
  recast() {
    for (const { things } of this.cells.values()) for (const t of things) t.color.mesh.castShadow = t.own.castShadow;
    this.again();
  }

  /** For checking: what has moved after all, and so stands still where it shouldn't. */
  astray() {
    const out: THREE.Mesh[] = [];
    for (const { things } of this.cells.values())
      for (const { own, above, all, color } of things) {
        const at = new THREE.Matrix4();
        for (const o of [...above, own]) {
          o.updateMatrix();
          at.multiply(o.matrix);
        }
        const [a, b] = [at.elements, color.mesh.matrixWorld.elements];
        if (a.some((x, i) => Math.abs(x - b[i]) > 0.002)) out.push(own);
        else if ((own as THREE.InstancedMesh).isInstancedMesh && (own as THREE.InstancedMesh).count !== all) out.push(own);
      }
    return out;
  }

  /** the materials and shapes in `kept` are the world's to throw away */
  dispose() {
    for (const d of this.depths) d.dispose();
    for (const { things } of this.cells.values()) for (const t of things)
        for (const v of VIEWS) {
          const mesh = t[v]?.mesh;
          mesh?.geometry.dispose();
          if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
        }
  }
}
