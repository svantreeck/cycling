/**
 * All that grows, wherever it stands: thousands of trees, hedges and bushes, of a few shapes each (crowns.ts, garden.ts), which
 * are drawn many at a time. As the camera moves on, each goes from the shape for one distance to the next. Those out of view
 * aren't drawn at all, nor are those behind a hill or a house. Their shadows are drawn from far simpler shapes, that only the
 * sun sees.
 */
import * as THREE from 'three/webgpu';
import { readyInSteps } from './book';
import type { Seer } from './crowd';
import { LOOKS, PICTURED, WILD, type Habit, type Level, type Look } from './crowns';
import { PLANTED, type Planted } from './garden';
import { EACH, Greens, lies } from './greens';
import type { Glance } from './hidden';
import { InShade, MOST } from './inShade';
import { PART, type Several } from './handover';
import { kindOf } from './pulled';
import { forgetful } from './slim';
import { finish, type Steps } from './steps';
import { canopy, type TreeKind, type TreeSpec } from './trees';
import { shadowReach, View, type Block } from './view';
import type { Wind } from './wind';

/** trees nearer the camera than this cast a shadow (m): past where those end (world.ts SHADOW_FAR_M), corners of the view included */
export const SHADED_M = 245;
/** and a leafier one up to here, if it's tall: the sun's nearer pictures show no others */
const SHADE_NEAR_M = 120;
const LOW_SHADE_NEAR_M = 40;
/** which could come into view is looked at each time it has moved this far (m) */
const AROUND_M = 60;
/** look for trees to swap each time the camera has moved this far (m); those nearest are looked at all the time */
const STEP_M = 4;
/** they're looked at together, in squares of land this wide (m), to see whether any are in view */
const LOT_M = 48;
/** and so many of those each way are first looked at as one, as most of what's around is out of view */
const PATCH = 4;
/** only what's this far off may be found to be behind something (m) */
const BEHIND_M = 60;
/** the distances are for a screen where something 1 m off and 1 m tall would be this many pixels */
const USUAL_PX = 1312;
/** on low graphics, they all begin with this shape, or the next they have */
const LOW: Level = 2;

/** What grows on a square of land: trees of all sorts, or one kind of what people plant. They all fit in a box, and in a ball round that. */
interface Lot extends Block {
  /** how big that ball is (m) */
  r: number;
  habit: Habit;
  /** its trees, by number: from the first of these to before the other */
  from: number;
  to: number;
  /** how many times as far as `habit` says each of them changes shape: the least and the most */
  least: number;
  most: number;
  /** is any of them drawn, or any of their shadows? */
  seen: boolean;
  shades: boolean;
  /** the shape that all of them have, and the same for their shadows: -1 if they differ */
  level: number;
  shade: number;
  /** so near that those of them out of view aren't drawn */
  near: boolean;
  /** how far their shadow reaches (shadowReach): -1 until you've been near */
  reach: number;
  /** are they all behind something, as they're taken to be at first, by which look (hidden.ts), and from which on is it worth finding out again while they're drawn? */
  hidden: boolean;
  judged: number;
  again: number;
}

/** Lots that lie together, in a box, and a ball that has all of theirs in it. */
interface Patch extends Block {
  r: number;
  lots: Lot[];
  /** how far off the last of them is gone, for a picture as sharp as an iPad's (m) */
  gone: number;
  /** is any of them drawn, or any of their shadows? */
  shows: boolean;
  /** are all of them behind something, and by which look? */
  hidden: boolean;
  judged: number;
}

/** what a tree is drawn in, at each distance, and its shadow */
interface Shape {
  crowns: Stand[];
  shades: Stand[];
}

/** where each tree is drawn now: in which stand, by its number, or 0 if in none, and where in there */
interface Places {
  stand: Uint16Array;
  slot: Uint32Array;
}

/**
 * All the trees, by number, in long rows of numbers. There are tens of thousands of them: if each were a thing of its own, a
 * phone's browser would have to look at them all each time it tidies up, and nothing moves while it does.
 */
class Trees {
  n = 0;
  /** What the graphics card is told of each (greens.ts `EACH`), so that it only has to be copied. But where that says how far off a tree's next shape takes over, this says how many times as far as its habit has it. */
  told = new Float32Array(0);
  /** the ball it fits in (m) */
  ball = new Float32Array(0);
  /** which of the forest's shapes it has */
  shape = new Uint16Array(0);
  readonly crown: Places = { stand: new Uint16Array(0), slot: new Uint32Array(0) };
  readonly shade: Places = { stand: new Uint16Array(0), slot: new Uint32Array(0) };

  /** Make room for this many. */
  grow(n: number) {
    this.n = n;
    this.told = longer(this.told, n * EACH);
    this.ball = longer(this.ball, n);
    this.shape = longer(this.shape, n);
    for (const at of [this.crown, this.shade]) {
      at.stand = longer(at.stand, n);
      at.slot = longer(at.slot, n);
    }
  }
}
function longer<T extends Float32Array | Uint16Array | Uint32Array>(list: T, n: number): T {
  const all = new (list.constructor as new (n: number) => T)(n);
  all.set(list);
  return all;
}
/** where in `told` some of it is */
const [HIGH, TALL, BY] = [1, 3, 7];

/** changed places this near each other are sent to the graphics card together, with those between */
const TOGETHER = 32;
/** there's room for so many trees at first, and in a stand once it has one */
const ROOM = 8192;
const FEW = 16;

/** Where the shape of a stand is among all: how many corners its triangles have, from which on, and what to add to their numbers. */
interface Stretch {
  count: number;
  first: number;
  base: number;
}

/**
 * Stands that are drawn from the same two lists, one of the corners of all their shapes, and one of all trees that are in
 * them. So there's nothing to tell the graphics card between two of the same material, and three.js takes those for one thing.
 */
class Wood {
  readonly stands: Stand[] = [];
  readonly groves: Grove[] = [];
  private corners?: THREE.BufferGeometry;
  /** the trees: each stand has a stretch of it */
  private list = new THREE.InstancedInterleavedBuffer(new Float32Array(ROOM * EACH), EACH);
  private end = 0;
  /** stretches nobody needs any more, by how long they are */
  private free = new Map<number, number[]>();

  /** Put the shapes of all stands together: from then on they can be drawn. */
  *join(): Steps {
    const { stands } = this;
    const shapes = stands.map((s) => s.shape!);
    if (!shapes.length) return;
    const all = new THREE.BufferGeometry();
    const total = (of: (g: THREE.BufferGeometry) => number) => shapes.reduce((n, g) => n + of(g), 0);
    const corners = total((g) => g.attributes.position.count);
    for (const [name, a] of Object.entries(shapes[0].attributes)) all.setAttribute(name, new THREE.BufferAttribute(new (kindOf(a))(corners * a.itemSize), a.itemSize, a.normalized));
    const index = new Uint16Array(total((g) => g.index!.count));
    let [first, base] = [0, 0];
    for (const [i, g] of shapes.entries()) {
      for (const [name, a] of Object.entries(g.attributes)) (all.attributes[name].array as Float32Array).set(a.array, base * a.itemSize);
      const { count, array } = g.index!;
      index.set(array, first);
      stands[i].stretch = { count, first, base };
      stands[i].shape = undefined;
      first += count;
      base += g.attributes.position.count;
      if (i % 16 === 15) yield;
    }
    all.setIndex(new THREE.BufferAttribute(index, 1));
    forgetful(all);
    this.corners = all;
    this.lay();
  }

  /** Have it all drawn from these lists. */
  private lay() {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, a] of Object.entries(this.corners!.attributes)) g.setAttribute(name, a);
    ['spot', 'turn', 'tint'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.list, 4, i * 4)));
    g.setIndex(this.corners!.index);
    g.instanceCount = 1;
    // the forest looks at what's in view itself
    g.boundingSphere = new THREE.Sphere();
    for (const { mesh } of this.groves) mesh.geometry = g;
  }

  /** A stretch of the list for `n` trees: where it begins. */
  room(n: number) {
    const had = this.free.get(n)?.pop();
    if (had !== undefined) return had;
    const from = this.end;
    this.end += n;
    const { array } = this.list;
    if (this.end * EACH > array.length) {
      const all = new Float32Array(array.length * 2);
      all.set(array);
      this.list = new THREE.InstancedInterleavedBuffer(all, EACH);
      this.lay();
    }
    return from;
  }
  leave(from: number, n: number) {
    const same = this.free.get(n);
    if (same) same.push(from);
    else this.free.set(n, [from]);
  }
  get numbers() {
    return this.list;
  }

  /** Before they're drawn: send the graphics card what has changed. */
  send() {
    for (const s of this.stands) s.send();
    for (const g of this.groves) g.lay();
  }
}

/** The stands of a wood that are of the same material, and show in the same pictures: three.js takes them for one thing. */
class Grove {
  readonly mesh = new THREE.Mesh<THREE.InstancedBufferGeometry>();
  readonly stands: Stand[] = [];
  changed = false;
  /** what's drawn of it */
  private several: Several = { n: 0, numbers: new Uint32Array(0) };

  constructor(readonly to: THREE.Group, readonly mat: THREE.Material, casts: boolean, receives: boolean) {
    Object.assign(this.mesh, { material: mat, castShadow: casts, receiveShadow: receives, frustumCulled: false, visible: false });
    this.mesh.userData.several = this.several;
    to.add(this.mesh);
  }

  /** Note how many trees are in each stand, and where. */
  lay() {
    if (!this.changed) return;
    this.changed = false;
    const { stands, several, mesh } = this;
    if (several.numbers.length < stands.length * PART) several.numbers = new Uint32Array(stands.length * PART);
    let n = 0;
    for (const { size, from, stretch } of stands) {
      if (!size) continue;
      const { count, first, base } = stretch!;
      several.numbers.set([count, size, first, base, from], n++ * PART);
    }
    several.n = n;
    mesh.visible = n > 0;
  }
}

/** Every tree of one shape, drawn together. Trees come and go; the gap left is filled by the last one. */
class Stand {
  /** which those are, by number */
  private mine: number[] = [];
  /** where they are in the list of the wood, and for how many there's room */
  from = 0;
  private room = 0;
  private changed: number[] = [];
  /** where its shape is, once they have been put together */
  stretch?: Stretch;

  /** `no`: its number, from 1 on. `at` is where all trees are drawn, or their shadows, and `end` how far off the next shape takes over (m) */
  constructor(readonly no: number, private trees: Trees, private at: Places, public shape: THREE.BufferGeometry | undefined, private end: number, private wood: Wood, private grove: Grove) {
    wood.stands.push(this);
    grove.stands.push(this);
  }

  get size() {
    return this.mine.length;
  }

  add(t: number) {
    const slot = this.mine.length;
    if (slot === this.room) this.widen();
    this.at.stand[t] = this.no;
    this.put(t, slot);
    this.grove.changed = true;
  }
  private widen() {
    const { wood, from, room, mine } = this;
    this.room = room * 2 || FEW;
    this.from = wood.room(this.room);
    if (!room) return;
    wood.numbers.array.copyWithin(this.from * EACH, from * EACH, (from + room) * EACH);
    wood.leave(from, room);
    this.changed = mine.map((_, slot) => slot);
  }

  remove(t: number) {
    const { mine, wood, grove } = this;
    const slot = this.at.slot[t];
    this.at.stand[t] = 0;
    const last = mine.pop()!;
    if (last !== t) this.put(last, slot);
    grove.changed = true;
    if (mine.length) return;
    wood.leave(this.from, this.room);
    this.room = this.changed.length = 0;
  }

  private put(t: number, slot: number) {
    this.mine[slot] = t;
    this.at.slot[t] = slot;
    const { told } = this.trees;
    const { array: a } = this.wood.numbers;
    const [i, from] = [(this.from + slot) * EACH, t * EACH];
    for (let k = 0; k < EACH; k++) a[i + k] = told[from + k];
    a[i + BY] = Math.min(NEVER_M, this.end * told[from + BY]);
    this.changed.push(slot);
  }

  /** Send the graphics card what changed, and little else: what lies close together goes at once, as each time costs more than what's in it. */
  send() {
    const { changed, from: start, wood: { numbers } } = this;
    if (!changed.length) return;
    changed.sort((a, b) => a - b);
    let from = changed[0];
    for (let i = 0; i < changed.length; i++) {
      const slot = changed[i];
      if (i + 1 < changed.length && changed[i + 1] - slot <= TOGETHER) continue;
      numbers.addUpdateRange((start + from) * EACH, (slot + 1 - from) * EACH);
      from = changed[i + 1];
    }
    numbers.needsUpdate = true;
    changed.length = 0;
  }
}

/** a tree fits in a ball this big, for how tall it is, and a little more for the wind, round a spot this high up (m); what's wider than tall needs a larger one */
const BALL = 0.62;
const BALL_M = 0.5;
const MIDDLE = 0.56;
export const ballOf = ({ kind, h, girth }: Pick<TreeSpec, 'kind' | 'h' | 'girth'>) => Math.max(h * Math.max(1, girth) * BALL, canopy(kind, h, girth)) + BALL_M;

/**
 * Trees that have come into sight stay for at least this many looks, a second or so, and for some up to half as many more:
 * those on the brink of a hill would come and go all the time, and each time the graphics card has to be told.
 */
const STAY_LOOKS = 16;

/** the first of these distances that's more than `m`, when all of them are `by` times as far: past the last, there's none */
function levelAt(ends: readonly number[], m: number, by: number, from: number) {
  let i = from;
  while (m >= ends[i] * by) i++;
  return i;
}
/** how far it is from here to there (m) */
const far = (x: number, y: number, z = 0) => Math.sqrt(x * x + y * y + z * z);
/** how far off the nearest of what's in a ball may be (m) */
const awayFrom = (from: THREE.Vector3, { x, y, z, r }: { x: number; y: number; z: number; r: number }) => far(x - from.x, y - from.y, z - from.z) - r;
/** the square of land something stands on, as one number, for the `group`th of the sorts that are told apart */
const squareOf = (group: number, x: number, z: number) => (group * 8192 + Math.floor(x / LOT_M) + 4096) * 8192 + Math.floor(z / LOT_M) + 4096;
/** further off than anything (m): the graphics card can't work with infinity */
const NEVER_M = 1e9;

/** where a camera is, how far the haze lets it see (m), what was last seen to stand in the way, whether it's a while since all trees were looked at, and whether water shows them too */
interface Now {
  position: THREE.Vector3;
  hazeM: number;
  last?: { glance: Glance; version: number };
  moved: boolean;
  mirrored: boolean;
}

type Kind = TreeSpec['kind'];
const KINDS = [...Object.keys(LOOKS), ...Object.keys(PLANTED)] as Kind[];

/** one sort of what grows */
interface Sort {
  habit: Habit;
  /** The number of the first of its shapes, and how many it has: they take turns. */
  first: number;
  looks: number;
  /** how many of it there are so far */
  met: number;
  /** those of one group are looked at together: all that grows wild is one */
  group: number;
}

/** Put together the lots that lie together. */
function patched(lots: Lot[]) {
  const squares = new Map<string, Lot[]>();
  for (const lot of lots) {
    const key = `${Math.floor(lot.x / LOT_M / PATCH)} ${Math.floor(lot.z / LOT_M / PATCH)}`;
    const square = squares.get(key);
    if (square) square.push(lot);
    else squares.set(key, [lot]);
  }
  return [...squares.values()].map((lots): Patch => {
    const [[x, hx], [y, hy], [z, hz]] = ([['x', 'hx'], ['y', 'hy'], ['z', 'hz']] as const).map(([k, h]) => {
      const [from, to] = [Math.min(...lots.map((l) => l[k] - l[h])), Math.max(...lots.map((l) => l[k] + l[h]))];
      return [(from + to) / 2, (to - from) / 2];
    });
    const r = Math.max(...lots.map((l) => far(l.x - x, l.y - y, l.z - z) + l.r));
    return { x, y, z, hx, hy, hz, r, lots, gone: Math.max(...lots.map(({ habit: { ends }, most }) => ends[ends.length - 1] * most)), shows: false, hidden: false, judged: -1 };
  });
}

/** How far up each of them stands in the shade of the others, 0…255 for as much as that can be (inShade.ts `MOST`). */
function* shadesOf(trees: TreeSpec[], sun: THREE.Vector3): Steps<Uint8Array> {
  const inShade = new InShade(trees, sun);
  const all = new Uint8Array(trees.length);
  for (let i = 0; i < all.length; i++) {
    if (i % 8000 === 0) yield;
    all[i] = Math.round((inShade.upTo(trees[i]) / MOST) * 255);
  }
  return all;
}

/** the patches near enough to matter for now, as few of the world's are, and where and in what haze that was found out: not yet */
const nowhere = () => ({ patches: [] as Patch[], from: new THREE.Vector3(Infinity), hazeM: 0 });

export class Forest {
  readonly group = new THREE.Group();
  private crowns = new THREE.Group();
  private shades = [new THREE.Group(), new THREE.Group()];
  private greens: Greens;
  private trees = new Trees();
  /** what's been planted since they were put in their places (`settle`) */
  private fresh: TreeSpec[] = [];
  private lots: Lot[] = [];
  private patches: Patch[] = [];
  private sorts = new Map<Kind, Sort>();
  private shapes: Shape[] = [];
  private stands: Stand[] = [];
  private woods: Wood[] = [];
  private view = new View();
  private seenFrom: { x: number; z: number } | null = null;
  private sun: THREE.Vector3;
  /** the land shadows fall on: none on low graphics, without shadows */
  private ground?: (x: number, z: number) => number;
  /** how sharp the picture is, 1 for an iPad's */
  private sharp = 1;
  private around = nowhere();

  /** `light`: the way to the sun, 1 long, and the land shadows fall on */
  constructor(private low: boolean, wind: Wind, light: { sun: THREE.Vector3; ground: (x: number, z: number) => number }) {
    this.greens = new Greens(wind, light.sun);
    this.sun = light.sun;
    if (!low) this.ground = light.ground;
    this.group.add(this.crowns, ...this.shades);
  }

  /** Get the shapes of these kinds, one at a time: a world has some of each. Without it, they're made once there's one of a kind. */
  *prepare(kinds = KINDS): Steps {
    const wood = new Wood();
    for (const kind of kinds) if (!this.sorts.has(kind)) this.sorts.set(kind, yield* this.sortOf(kind, wood));
    if (!wood.stands.length) return;
    yield* wood.join();
    this.woods.push(wood);
  }

  /** Draw what grows in `o` too (kit.ts `grow`), if anything does. */
  take(o: THREE.Object3D) {
    const found: TreeSpec[] = [];
    const p = new THREE.Vector3();
    o.traverse((x) => {
      const { plants } = x.userData as { plants?: TreeSpec[] };
      if (!plants) return;
      x.updateWorldMatrix(true, false);
      const { matrixWorld: m } = x;
      const [size, turn] = [m.getMaxScaleOnAxis(), Math.atan2(m.elements[8], m.elements[0])];
      for (const t of plants) {
        p.set(t.x, t.y, t.z).applyMatrix4(m);
        found.push({ ...t, x: p.x, y: p.y, z: p.z, h: t.h * size, rot: t.rot + turn });
      }
      // it's ours now
      plants.length = 0;
    });
    if (found.length) this.plant(found);
    return found.length > 0;
  }

  /** These are to grow here from now on (`settle`). */
  plant(specs: TreeSpec[]) {
    for (const s of specs) {
      if (!this.sorts.has(s.kind)) finish(this.prepare([s.kind]));
      this.fresh.push(s);
    }
  }

  private *sortOf(kind: Kind, wood: Wood): Steps<Sort> {
    const wild = kind in LOOKS;
    const { as: habit, looks } = wild ? { as: WILD, looks: LOOKS[kind as TreeKind] } : PLANTED[kind as Planted];
    const mine = yield* this.shapesFor(habit, looks, wood);
    const first = this.shapes.length;
    this.shapes.push(...mine);
    return { habit, first, looks: looks.length, met: 0, group: wild ? 0 : this.sorts.size + 1 };
  }

  /** What the different looks of a kind are drawn in: from far off they're all alike. */
  private *shapesFor(habit: Habit, looks: Look[], wood: Wood): Steps<Shape[]> {
    const { steps, ends, shaded } = habit;
    const { greens, trees, stands } = this;
    const alike: Level = 5;
    const groveOf = (to: THREE.Group, mat: THREE.Material, takesShade: boolean) => {
      const had = wood.groves.find((g) => g.to === to && g.mat === mat);
      if (had) return had;
      const grove = new Grove(to, mat, to !== this.crowns, takesShade);
      wood.groves.push(grove);
      return grove;
    };
    const stand = (shape: THREE.BufferGeometry, mat: THREE.Material, end: number, to: THREE.Group, takesShade = false) => {
      const s = new Stand(stands.length + 1, trees, to === this.crowns ? trees.crown : trees.shade, shape, end, wood, groveOf(to, mat, takesShade));
      stands.push(s);
      return s;
    };
    const all: Shape[] = [];
    for (const look of looks) {
      const [crowns, shades]: Stand[][] = [[], []];
      for (let k = this.firstOf(habit); k < steps.length; k++) {
        const level = steps[k];
        const near = !!this.ground && level <= shaded;
        const mat = level <= shaded ? greens.near : level < PICTURED ? greens.mid : greens.far;
        crowns[k] = all.length && level >= alike ? all[0].crowns[k] : stand((yield* look.inSteps(level, steps[k + 1] ?? level)).shape(), mat, ends[k], this.crowns, near);
        yield;
      }
      if (this.ground) for (const [k, s] of (['shade', 'far shade'] as const).entries()) shades.push(stand((yield* look.inSteps(s)).shape(), greens.far, NEVER_M, this.shades[k]));
      yield;
      all.push({ crowns, shades });
    }
    return all;
  }

  /** the first of the steps it's drawn in */
  private firstOf({ steps }: Habit) {
    return this.low ? steps.findIndex((level) => level >= LOW) : 0;
  }

  /** Put all that has been planted in its place: from then on it can be drawn. It's best done once, for all of it, as what's planted later is out of the shade of what's there. */
  *settle(): Steps {
    const { fresh, trees, sorts } = this;
    if (!fresh.length) return;
    this.fresh = [];
    const shades = yield* readyInSteps(fresh.length, () => shadesOf(fresh, this.sun));
    yield;
    // how many there are on each lot
    const squares = new Map<number, Lot>();
    const lots = fresh.map(({ kind, x, z }) => {
      const { habit, group } = sorts.get(kind)!;
      const square = squareOf(group, x, z);
      let lot = squares.get(square);
      if (!lot) squares.set(square, (lot = { x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, r: 0, habit, from: 0, to: 0, least: 0, most: 0, seen: false, shades: false, level: -1, shade: -1, near: false, reach: -1, hidden: true, judged: -1, again: 0 }));
      lot.to++;
      return lot;
    });
    // so that those of one lot come one after another
    let { n } = trees;
    trees.grow(n + fresh.length);
    for (const lot of squares.values()) {
      const { to } = lot;
      lot.from = lot.to = n;
      n += to;
    }
    yield;
    fresh.forEach((s, i) => this.write(lots[i].to++, s, shades[i]));
    yield;
    const box = new THREE.Box3();
    for (const lot of squares.values()) {
      this.measure(lot, box);
      this.lots.push(lot);
    }
    this.patches.push(...patched([...squares.values()]));
    this.around = nowhere();
  }

  /** All there's to know about the `t`th of them. */
  private write(t: number, s: TreeSpec, shade: number) {
    const { told, ball, shape } = this.trees;
    const sort = this.sorts.get(s.kind)!;
    const i = t * EACH;
    told[i] = s.x;
    told[i + HIGH] = s.y;
    told[i + 2] = s.z;
    told[i + TALL] = s.h;
    told[i + 4] = Math.cos(s.rot) * s.girth;
    told[i + 5] = Math.sin(s.rot) * s.girth;
    told[i + 6] = lies(s.snow ?? 0, (shade / 255) * MOST);
    told[i + BY] = sort.habit.byHeight ? s.h : 1;
    told[i + 8] = s.color.r;
    told[i + 9] = s.color.g;
    told[i + 10] = s.color.b;
    told[i + 11] = s.second ?? 0;
    ball[t] = ballOf(s);
    shape[t] = sort.first + (s.look ?? sort.met++ % sort.looks);
  }

  /** How big a lot is, trunk to top, and as far as the branches reach. */
  private measure(lot: Lot, box: THREE.Box3) {
    const { told, ball } = this.trees;
    const p = new THREE.Vector3();
    box.makeEmpty();
    [lot.least, lot.most] = [Infinity, 0];
    for (let t = lot.from; t < lot.to; t++) {
      const [i, r] = [t * EACH, ball[t]];
      const [x, y, z, h, by] = [told[i], told[i + HIGH], told[i + 2], told[i + TALL], told[i + BY]];
      box.expandByPoint(p.set(x - r, y - h * 0.05, z - r));
      box.expandByPoint(p.set(x + r, y + h * 1.2, z + r));
      lot.least = Math.min(lot.least, by);
      lot.most = Math.max(lot.most, by);
    }
    ({ x: lot.x, y: lot.y, z: lot.z } = box.getCenter(p));
    ({ x: lot.hx, y: lot.hy, z: lot.hz } = box.getSize(p).divideScalar(2));
    lot.r = far(lot.hx, lot.hy, lot.hz);
  }

  private sharpen(pixel: number) {
    const sharp = Math.min(1.35, Math.max(0.4, 1 / pixel / USUAL_PX));
    if (Math.abs(sharp / this.sharp - 1) < 0.01) return;
    this.sharp = this.greens.sharp.value = sharp;
    this.lookAgain();
  }
  private lookAgain() {
    this.seenFrom = null;
    for (const lot of this.lots) lot.level = lot.shade = -1;
  }

  /**
   * Draw the trees this camera sees, each in the shape for how far off it is. `level` is the height of the water, if it shows
   * reflections. Beyond `hazeM` the haze hides them all, `last` is what was last seen to stand in the way, and `pixel` how big
   * something 1 m away has to be to cover one (m).
   */
  update(camera: THREE.PerspectiveCamera, level: number | null, hazeM = Infinity, last?: { glance: Glance; version: number }, pixel?: number) {
    if (this.fresh.length) finish(this.settle());
    if (pixel) this.sharpen(pixel);
    const { position } = camera;
    const moved = !this.seenFrom || far(position.x - this.seenFrom.x, position.z - this.seenFrom.z) >= STEP_M;
    if (moved) this.seenFrom = { x: position.x, z: position.z };
    const { around, view, ground, sharp } = this;
    camera.updateMatrixWorld();
    view.look(camera, level);
    if (around.from.distanceTo(position) + hazeM - around.hazeM >= AROUND_M) {
      around.from.copy(position);
      around.hazeM = hazeM;
      around.patches = this.patches.filter((p) => p.shows || awayFrom(position, p) < Math.min(hazeM, p.gone * sharp) + AROUND_M);
    }
    const now = { position, hazeM, last, moved, mirrored: level !== null };
    // up to there anything may cast a shadow into view, or be too near to stand behind something
    const near = ground ? SHADED_M : BEHIND_M;
    for (const patch of around.patches) {
      const { x, y, z, r, lots } = patch;
      const off = awayFrom(position, patch) >= near;
      // nothing of it shows, nor will it
      if (!patch.shows && (off || !ground) && (!view.holds(x, y, z, r) || (off && this.buried(patch, now)))) continue;
      patch.shows = false;
      for (const lot of lots) {
        this.look(lot, now);
        if (lot.seen || lot.shades) patch.shows = true;
      }
    }
    for (const wood of this.woods) wood.send();
  }

  /** See to it that the trees of a lot are drawn as this camera sees them. */
  private look(lot: Lot, { position, hazeM, last, moved, mirrored }: Now) {
    const { view, sun, ground, sharp } = this;
    const { x, y, z, r, habit, from, to } = lot;
    const { ends } = habit;
    const away = awayFrom(position, lot);
    const within = away < hazeM && away < ends[ends.length - 1] * lot.most * sharp;
    if (!within && !lot.seen && !lot.shades) return;
    const inView = within && view.holds(x, y, z, r);
    const flat = far(x - position.x, z - position.z);
    if (ground && (lot.shades || away < SHADED_M)) {
      if (lot.reach < 0) lot.reach = shadowReach(x, y, z, r, sun, ground);
      this.shade(lot, within && away < SHADED_M && (inView || view.catches(x, y, z, r, sun, lot.reach)), flat, moved, position);
    }
    const seen = inView && !(last && away >= BEHIND_M && this.hides(lot, last, mirrored));
    const first = this.firstOf(habit);
    if (seen && away < ends[1] * lot.most * sharp) {
      // some of those round you are out of view, and they have the most triangles
      for (let t = from; t < to; t++) this.dress(t, this.isInView(t) ? this.levelOf(t, ends, position, first) : -1);
      lot.seen = lot.near = true;
      lot.level = -1;
      return;
    }
    if (seen === lot.seen && !lot.near && !(seen && moved)) return;
    lot.near = false;
    const [least, most] = [levelAt(ends, Math.max(0, flat - r), lot.most * sharp, first), levelAt(ends, flat + r, lot.least * sharp, first)];
    const all = !seen ? -1 : least === most ? least : -1;
    if (seen && lot.seen && all >= 0 && all === lot.level) return;
    for (let t = from; t < to; t++) this.dress(t, !seen ? -1 : all >= 0 ? all : this.levelOf(t, ends, position, first));
    lot.seen = seen;
    lot.level = all;
  }

  private isInView(t: number) {
    const { told, ball } = this.trees;
    const i = t * EACH;
    return this.view.holds(told[i], told[i + HIGH] + told[i + TALL] * MIDDLE, told[i + 2], ball[t]);
  }
  /** how far off a tree is from above (m), as the graphics card sees it too (greens.ts) */
  private flatTo(t: number, from: THREE.Vector3) {
    const { told } = this.trees;
    return far(told[t * EACH] - from.x, told[t * EACH + 2] - from.z);
  }
  private levelOf(t: number, ends: readonly number[], from: THREE.Vector3, first: number) {
    return levelAt(ends, this.flatTo(t, from), this.trees.told[t * EACH + BY] * this.sharp, first);
  }

  /** Draw a tree in this shape, or not at all. */
  private dress(t: number, level: number) {
    const { crown, shape } = this.trees;
    this.move(t, crown, level < 0 ? undefined : this.shapes[shape[t]].crowns[level]);
  }

  /** Have a tree, or its shadow, drawn in this stand rather than the one it's in now, or in none. */
  private move(t: number, { stand }: Places, to: Stand | undefined) {
    const was = stand[t];
    if (was === (to ? to.no : 0)) return;
    if (was) this.stands[was - 1].remove(t);
    to?.add(t);
  }

  /** And the shadows of a lot, if they show. */
  private shade(lot: Lot, seen: boolean, flat: number, moved: boolean, from: THREE.Vector3) {
    if (seen === lot.shades && !(seen && moved)) return;
    const { r } = lot;
    const { shade, shape } = this.trees;
    const nearM = lot.habit.steps[0] ? LOW_SHADE_NEAR_M : SHADE_NEAR_M;
    const all = !seen ? -1 : flat + r < nearM ? 0 : flat - r >= nearM ? 1 : -1;
    if (seen && lot.shades && all >= 0 && all === lot.shade) return;
    for (let t = lot.from; t < lot.to; t++) this.move(t, shade, seen ? this.shapes[shape[t]].shades[all >= 0 ? all : this.flatTo(t, from) < nearM ? 0 : 1] : undefined);
    lot.shades = seen;
    lot.shade = all;
  }

  /** Before three.js looks for what to draw: you and the water see the trees, and the sun only what makes their shadows. */
  seenBy(as: Seer) {
    const sun = as !== 'view' && as !== 'mirror';
    this.crowns.visible = !sun;
    this.shades[0].visible = sun;
    this.shades[1].visible = as === 'wide';
  }

  /** The same for a whole patch, far enough off for that. */
  private buried(patch: Patch, { last, mirrored }: Pick<Now, 'last' | 'mirrored'>) {
    if (!last) return false;
    if (patch.judged !== last.version) [patch.judged, patch.hidden] = [last.version, last.glance.hidesFar(patch, mirrored)];
    return patch.hidden;
  }

  /** Are they all behind something, in the water too if it's `mirrored`? */
  private hides(lot: Lot, { glance, version }: { glance: Glance; version: number }, mirrored: boolean) {
    if (lot.judged === version || (lot.seen && version < lot.again)) return lot.hidden;
    const was = lot.hidden;
    lot.judged = version;
    lot.hidden = glance.hidesFar(lot, mirrored);
    if (was && !lot.hidden) lot.again = version + STAY_LOOKS + (Math.abs(Math.round(lot.x - lot.hx)) % (STAY_LOOKS / 2));
    return lot.hidden;
  }

  /** Simpler trees and no shadows, when a slow device drops to low graphics. */
  setLow() {
    this.low = true;
    this.ground = undefined;
    for (const lot of this.lots) {
      for (let t = lot.from; t < lot.to; t++) this.move(t, this.trees.shade, undefined);
      lot.shades = false;
    }
    this.lookAgain();
  }
}
