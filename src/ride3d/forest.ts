/**
 * All that grows, wherever it stands: thousands of trees, hedges and bushes, of a few shapes each (crowns.ts, garden.ts), which
 * are drawn many at a time. As the camera moves on, each goes from the shape for one distance to the next. Those out of view
 * aren't drawn at all, nor are those behind a hill or a house. Their shadows are drawn from far simpler shapes, that only the
 * sun sees.
 */
import * as THREE from 'three/webgpu';
import type { Seer } from './crowd';
import { LOOKS, PICTURED, WILD, type Habit, type Level, type Look } from './crowns';
import { PLANTED, type Planted } from './garden';
import { EACH, Greens, lies } from './greens';
import type { Glance } from './hidden';
import { InShade } from './inShade';
import { bySquare, shadowEnd, View } from './squares';
import { canopy, type TreeKind, type TreeSpec } from './trees';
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
/** only what's this far off may be found to be behind something (m) */
const BEHIND_M = 60;
/** the distances are for a screen where something 1 m off and 1 m tall would be this many pixels */
const USUAL_PX = 1312;
/** on low graphics, they all begin with this shape, or the next they have */
const LOW: Level = 2;

/** what grows on a square of land: trees of all sorts, or one kind of what people plant */
interface Lot {
  trees: Tree[];
  habit: Habit;
  /** how many times as far as `habit` says each of them changes shape, from the least to the most */
  by: [number, number];
  /** what they all fit in */
  ball: THREE.Sphere;
  box: THREE.Box3;
  /** are they all behind something, by which look (hidden.ts), and from which on is it worth finding out again while they're drawn? */
  hidden: { yes: boolean; judged: number; again: number };
  /** where their shadow ends (shadowEnd), once you've been near */
  shadow?: THREE.Vector3 | null;
  /** is any of them drawn, or any of their shadows? */
  seen: boolean;
  shades: boolean;
  /** the shape that all of them have, and the same for their shadows: -1 if they differ */
  level: number;
  shade: number;
  /** so near that those of them out of view aren't drawn */
  near: boolean;
}

/** what a tree is drawn in, at each distance, and its shadow */
interface Shape {
  habit: Habit;
  crowns: Stand[];
  shades: Stand[];
}

interface Tree extends TreeSpec {
  shape: Shape;
  /** how many times as far as its habit says it changes shape */
  by: number;
  /** the ball it fits in (m) */
  ball: number;
  /** which of them it's in now, while it's in view, and where */
  crown: Stand | null;
  slot: number;
  /** and its shadow */
  shade: Stand | null;
  shadeSlot: number;
  /** how far up it's in the shade (inShade.ts), once it has been in view */
  shadeTo: number;
}

/** changed places this near each other are sent to the graphics card together, with those between */
const TOGETHER = 32;
/** there's room for so many trees at first */
const ROOM = 64;

/** Every tree of one shape, drawn together. Trees come and go; the gap left is filled by the last one. */
class Stand {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private trees: Tree[] = [];
  private numbers = new THREE.InstancedInterleavedBuffer(new Float32Array(0), EACH);
  private changed: number[] = [];

  /** `end` is how far off the next shape takes over (m) */
  constructor(private shape: THREE.BufferGeometry, mat: THREE.Material, private end: number, private casts: boolean, shaded: boolean) {
    this.mesh = new THREE.Mesh(this.sized(ROOM), mat);
    this.mesh.castShadow = casts;
    this.mesh.receiveShadow = shaded;
    // the forest looks at what's in view itself
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** The shape with room for so many. */
  private sized(room: number) {
    const all = new Float32Array(room * EACH);
    all.set(this.numbers.array);
    this.numbers = new THREE.InstancedInterleavedBuffer(all, EACH);
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, a] of Object.entries(this.shape.attributes)) g.setAttribute(name, a);
    ['spot', 'turn', 'tint'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.numbers, 4, i * 4)));
    g.setIndex(this.shape.index);
    g.boundingSphere = this.shape.boundingSphere;
    g.instanceCount = this.trees.length;
    return g;
  }

  add(t: Tree) {
    const slot = this.trees.length;
    if (slot * EACH === this.numbers.array.length) this.mesh.geometry = this.sized(slot * 2);
    if (this.casts) t.shade = this;
    else t.crown = this;
    this.put(t, slot);
    this.counted();
  }

  remove(t: Tree) {
    const slot = this.casts ? t.shadeSlot : t.slot;
    if (this.casts) t.shade = null;
    else t.crown = null;
    const last = this.trees.pop()!;
    if (last !== t) this.put(last, slot);
    this.counted();
  }

  /** nor is it looked through for every picture when it has none */
  private counted() {
    this.mesh.geometry.instanceCount = this.trees.length;
    this.mesh.visible = this.trees.length > 0;
  }

  private put(t: Tree, slot: number) {
    this.trees[slot] = t;
    if (this.casts) t.shadeSlot = slot;
    else t.slot = slot;
    const { array: a } = this.numbers;
    const i = slot * EACH;
    a[i] = t.x;
    a[i + 1] = t.y;
    a[i + 2] = t.z;
    a[i + 3] = t.h;
    a[i + 4] = Math.cos(t.rot) * t.girth;
    a[i + 5] = Math.sin(t.rot) * t.girth;
    a[i + 6] = lies(t.snow ?? 0, t.shadeTo);
    a[i + 7] = Math.min(NEVER_M, this.end * t.by);
    a[i + 8] = t.color.r;
    a[i + 9] = t.color.g;
    a[i + 10] = t.color.b;
    a[i + 11] = t.second ?? 0;
    this.changed.push(slot);
  }

  /** Send the graphics card what changed, and little else: what lies close together goes at once, as each time costs more than what's in it. */
  send() {
    const { changed, numbers } = this;
    if (!changed.length) return;
    changed.sort((a, b) => a - b);
    let from = changed[0];
    for (let i = 0; i < changed.length; i++) {
      const slot = changed[i];
      if (i + 1 < changed.length && changed[i + 1] - slot <= TOGETHER) continue;
      numbers.addUpdateRange(from * EACH, (slot + 1 - from) * EACH);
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

/** a box round these trees, trunk to top, and as far as their branches reach */
function boxRound(trees: Tree[]) {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const { x, y, z, h, ball: r } of trees) {
    box.expandByPoint(p.set(x - r, y - h * 0.05, z - r));
    box.expandByPoint(p.set(x + r, y + h * 1.2, z + r));
  }
  return box;
}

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
/** how far off it is from above (m), as the graphics card sees it too (greens.ts) */
const flatTo = ({ x, z }: Tree, from: THREE.Vector3) => Math.sqrt((x - from.x) ** 2 + (z - from.z) ** 2);
/** further off than anything (m): the graphics card can't work with infinity */
const NEVER_M = 1e9;

export class Forest {
  readonly group = new THREE.Group();
  private crowns = new THREE.Group();
  private shades = [new THREE.Group(), new THREE.Group()];
  private greens: Greens;
  private inShade: InShade;
  private lots: Lot[] = [];
  private shapes = new Map<TreeSpec['kind'], Shape[]>();
  /** how many there have been of each kind */
  private met = new Map<TreeSpec['kind'], number>();
  private stands: Stand[] = [];
  private view = new View();
  private seenFrom: { x: number; z: number } | null = null;
  /** none on low graphics, without shadows */
  private light?: { sun: THREE.Vector3; ground: (x: number, z: number) => number };
  /** how sharp the picture is, 1 for an iPad's */
  private sharp = 1;
  /** those near enough to matter for now: few of the world's are */
  private around: { lots: Lot[]; from: THREE.Vector3; hazeM: number } = { lots: [], from: new THREE.Vector3(Infinity), hazeM: 0 };

  /** `light`: the way to the sun, 1 long, and the land shadows fall on */
  constructor(specs: TreeSpec[], private low: boolean, wind: Wind, light: { sun: THREE.Vector3; ground: (x: number, z: number) => number }) {
    this.greens = new Greens(wind, light.sun);
    if (!low) this.light = light;
    this.inShade = new InShade([], light.sun);
    this.plant(specs);
    this.group.add(this.crowns, ...this.shades);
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
    });
    if (found.length) this.plant(found);
    return found.length > 0;
  }

  private plant(specs: TreeSpec[]) {
    const kinds = new Map<Habit | TreeSpec['kind'], Tree[]>();
    for (const s of specs) {
      const wild = s.kind in LOOKS;
      const { as, looks } = wild ? { as: WILD, looks: LOOKS[s.kind as TreeKind] } : PLANTED[s.kind as Planted];
      const some = this.shapes.get(s.kind) ?? this.shapesFor(as, looks);
      this.shapes.set(s.kind, some);
      const n = this.met.get(s.kind) ?? 0;
      this.met.set(s.kind, n + 1);
      const t = { ...s, shape: some[n % some.length], by: as.byHeight ? s.h : 1, ball: ballOf(s), crown: null, slot: 0, shade: null, shadeSlot: 0, shadeTo: -1 };
      const alike = kinds.get(wild ? as : s.kind);
      if (alike) alike.push(t);
      else kinds.set(wild ? as : s.kind, [t]);
    }
    for (const trees of kinds.values()) {
      this.inShade.add(trees);
      for (const mine of bySquare(trees, LOT_M)) {
        const box = boxRound(mine);
        const by = mine.map((t) => t.by);
        this.lots.push({ trees: mine, habit: mine[0].shape.habit, by: [Math.min(...by), Math.max(...by)], box, ball: box.getBoundingSphere(new THREE.Sphere()), hidden: { yes: false, judged: -1, again: 0 }, seen: false, shades: false, level: -1, shade: -1, near: false });
      }
    }
    // look which are near again
    this.around.from.setScalar(Infinity);
  }

  /** What the different looks of a kind are drawn in: from far off they're all alike. */
  private shapesFor(habit: Habit, looks: Look[]): Shape[] {
    const { steps, ends, shaded } = habit;
    const { greens } = this;
    const alike: Level = 5;
    const stand = (shape: THREE.BufferGeometry, mat: THREE.Material, end: number, to: THREE.Group, takesShade = false) => {
      const s = new Stand(shape, mat, end, to !== this.crowns, takesShade);
      this.stands.push(s);
      to.add(s.mesh);
      return s;
    };
    const crowns: Stand[][] = [];
    return looks.map((look, i) => {
      crowns[i] = [];
      for (let k = this.firstOf(habit); k < steps.length; k++) {
        const level = steps[k];
        const near = !!this.light && level <= shaded;
        const mat = level <= shaded ? greens.near : level < PICTURED ? greens.mid : greens.far;
        crowns[i][k] = i && level >= alike ? crowns[0][k] : stand(look(level, steps[k + 1] ?? level).shape(), mat, ends[k], this.crowns, near);
      }
      return { habit, crowns: crowns[i], shades: this.light ? (['shade', 'far shade'] as const).map((s, k) => stand(look(s).shape(), greens.far, NEVER_M, this.shades[k])) : [] };
    });
  }

  /** the first of the steps it's drawn in */
  private firstOf({ steps }: Habit) {
    return this.low ? steps.findIndex((level) => level >= LOW) : 0;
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
    if (pixel) this.sharpen(pixel);
    const { position } = camera;
    const { x, z } = position;
    const moved = !this.seenFrom || Math.sqrt((x - this.seenFrom.x) ** 2 + (z - this.seenFrom.z) ** 2) >= STEP_M;
    if (moved) this.seenFrom = { x, z };
    this.view.look(camera, level);
    const { around, light, sharp } = this;
    if (around.from.distanceTo(position) + hazeM - around.hazeM >= AROUND_M) {
      around.from.copy(position);
      around.hazeM = hazeM;
      around.lots = this.lots.filter((lot) => lot.seen || lot.shades || lot.ball.center.distanceTo(position) - lot.ball.radius < Math.min(hazeM, this.goneM(lot)) + AROUND_M);
    }
    for (const lot of around.lots) {
      const { habit, by } = lot;
      const { ends } = habit;
      const { center, radius } = lot.ball;
      const away = center.distanceTo(position) - radius;
      const within = away < hazeM && away < this.goneM(lot);
      if (!within && !lot.seen && !lot.shades) continue;
      const inView = within && this.view.sees(lot.ball);
      const flat = Math.sqrt((center.x - x) ** 2 + (center.z - z) ** 2);
      if (light && (lot.shades || away < SHADED_M)) {
        if (lot.shadow === undefined) lot.shadow = shadowEnd(lot.ball, light.sun, light.ground);
        this.shade(lot, within && away < SHADED_M && (inView || this.view.sees(lot.ball, lot.shadow!)), flat, moved, position);
      }
      const seen = inView && !(last && away >= BEHIND_M && this.hides(lot, last, level !== null));
      const first = this.firstOf(habit);
      if (seen && away < ends[1] * by[1] * sharp) {
        // some of those round you are out of view, and they have the most triangles
        for (const t of lot.trees) this.dress(t, this.view.holds(t.x, t.y + t.h * MIDDLE, t.z, t.ball) ? levelAt(ends, flatTo(t, position), t.by * sharp, first) : -1);
        lot.seen = lot.near = true;
        lot.level = -1;
        continue;
      }
      if (seen === lot.seen && !lot.near && !(seen && moved)) continue;
      lot.near = false;
      const [least, most] = [levelAt(ends, Math.max(0, flat - radius), by[1] * sharp, first), levelAt(ends, flat + radius, by[0] * sharp, first)];
      const all = !seen ? -1 : least === most ? least : -1;
      if (seen && lot.seen && all >= 0 && all === lot.level) continue;
      for (const t of lot.trees) this.dress(t, !seen ? -1 : all >= 0 ? all : levelAt(ends, flatTo(t, position), t.by * sharp, first));
      lot.seen = seen;
      lot.level = all;
    }
    for (const stand of this.stands) stand.send();
  }

  /** from how far off they're not drawn at all */
  private goneM({ habit: { ends }, by }: Lot) {
    return ends[ends.length - 1] * by[1] * this.sharp;
  }

  /** Draw a tree in this shape, or not at all. */
  private dress(t: Tree, level: number) {
    const want = level < 0 ? null : (t.shape.crowns[level] ?? null);
    if (want === t.crown) return;
    if (t.shadeTo < 0) t.shadeTo = this.inShade.upTo(t);
    t.crown?.remove(t);
    want?.add(t);
  }

  /** And the shadows of a lot, if they show. */
  private shade(lot: Lot, seen: boolean, flat: number, moved: boolean, from: THREE.Vector3) {
    if (seen === lot.shades && !(seen && moved)) return;
    const { radius } = lot.ball;
    const nearM = lot.habit.steps[0] ? LOW_SHADE_NEAR_M : SHADE_NEAR_M;
    const all = !seen ? -1 : flat + radius < nearM ? 0 : flat - radius >= nearM ? 1 : -1;
    if (seen && lot.shades && all >= 0 && all === lot.shade) return;
    for (const t of lot.trees) {
      const want = !seen ? null : t.shape.shades[all >= 0 ? all : flatTo(t, from) < nearM ? 0 : 1];
      if (want === t.shade) continue;
      t.shade?.remove(t);
      want?.add(t);
    }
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

  /** Are they all behind something, in the water too if it's `mirrored`? */
  private hides({ box, hidden, seen }: Lot, { glance, version }: { glance: Glance; version: number }, mirrored: boolean) {
    if (hidden.judged === version || (seen && version < hidden.again)) return hidden.yes;
    const was = hidden.yes;
    hidden.judged = version;
    hidden.yes = glance.hidesFar(box, mirrored);
    if (was && !hidden.yes) hidden.again = version + STAY_LOOKS + (Math.abs(Math.round(box.min.x)) % (STAY_LOOKS / 2));
    return hidden.yes;
  }

  /** Simpler trees and no shadows, when a slow device drops to low graphics. */
  setLow() {
    this.low = true;
    this.light = undefined;
    for (const lot of this.lots) {
      for (const t of lot.trees) t.shade?.remove(t);
      lot.shades = false;
    }
    this.lookAgain();
  }
}
