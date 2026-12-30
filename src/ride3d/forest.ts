/**
 * All that grows, wherever it stands: thousands of trees, of a few shapes each (crowns.ts), which are drawn many at a time. As
 * the camera moves on, each goes from the shape for one distance to the next. Those out of view aren't drawn at all, nor are
 * those behind a hill or a house. Their shadows are drawn from far simpler shapes, that only the sun sees.
 */
import * as THREE from 'three/webgpu';
import type { Seer } from './crowd';
import { ENDS, LOOKS, PICTURED, type Level, type Look, type Shade } from './crowns';
import { EACH, Greens, lies } from './greens';
import type { Glance } from './hidden';
import { InShade } from './inShade';
import { bySquare, shadowEnd, View } from './squares';
import type { TreeKind, TreeSpec } from './trees';
import type { Wind } from './wind';

/** trees nearer the camera than this cast a shadow (m): past where those end (world.ts SHADOW_FAR_M), corners of the view included */
export const SHADED_M = 245;
/** and a leafier one up to here: the sun's nearer pictures show no others */
const SHADE_NEAR_M = 120;
/** which could come into view is looked at each time it has moved this far (m) */
const AROUND_M = 60;
/** look for trees to swap each time the camera has moved this far (m); those nearest are looked at all the time */
const STEP_M = 4;
/** they're looked at together, in squares of land this wide (m), to see whether any are in view */
const LOT_M = 48;
/** only what's this far off may be found to be behind something (m) */
const BEHIND_M = 60;
/** the distances in crowns.ts are for a screen where something 1 m off and 1 m tall would be this many pixels */
const USUAL_PX = 1312;
/** on low graphics, trees begin with this shape */
const LOW: Level = 2;

interface Lot {
  trees: Tree[];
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
}

/** what a tree is drawn in, at each distance, and its shadow */
interface Shape {
  crowns: Stand[];
  shades: Stand[];
}

interface Tree extends TreeSpec {
  shape: Shape;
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
    a[i + 7] = this.end;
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

/** a tree fits in a ball this big, for how tall it is, and a little more for the wind, round a spot this high up (m) */
const BALL = 0.62;
const BALL_M = 0.5;
const MIDDLE = 0.56;

/** a box round these trees, trunk to top, and as far as their branches reach */
function boxRound(trees: Tree[]) {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const { x, y, z, h, girth } of trees) {
    const r = h * girth * BALL + BALL_M;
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

/** the first of these distances that's more than `m`, when all of them are `by` times as far */
function levelAt(ends: readonly number[], m: number, by: number, from: number) {
  let i = from;
  while (m >= ends[i] * by) i++;
  return i;
}
const SHADE_ENDS = [SHADE_NEAR_M, Infinity];
/** up to this shape the sun's shadows fall on trees (greens.ts) */
const SHADED: Level = 1;
/** further off than anything (m): the graphics card can't work with infinity */
const NEVER_M = 1e9;

export class Forest {
  readonly group = new THREE.Group();
  private crowns = new THREE.Group();
  private shades = [new THREE.Group(), new THREE.Group()];
  private greens: Greens;
  private inShade: InShade;
  private lots: Lot[];
  private stands: Stand[] = [];
  private view = new View();
  private seenFrom: { x: number; z: number } | null = null;
  private first: Level = 0;
  /** none on low graphics, without shadows */
  private light?: { sun: THREE.Vector3; ground: (x: number, z: number) => number };
  /** how sharp the picture is, 1 for an iPad's */
  private sharp = 1;
  /** those near enough to matter for now: few of the world's are */
  private around: { lots: Lot[]; from: THREE.Vector3; hazeM: number } = { lots: [], from: new THREE.Vector3(Infinity), hazeM: 0 };

  /** `light`: the way to the sun, 1 long, and the land shadows fall on */
  constructor(specs: TreeSpec[], low: boolean, wind: Wind, light: { sun: THREE.Vector3; ground: (x: number, z: number) => number }) {
    this.greens = new Greens(wind, light.sun);
    if (!low) this.light = light;
    if (low) this.first = LOW;
    const shapes = new Map<TreeKind, Shape[]>();
    const met = new Map<TreeKind, number>();
    const trees = specs.map((s): Tree => {
      const some = shapes.get(s.kind) ?? this.shapesFor(LOOKS[s.kind]);
      shapes.set(s.kind, some);
      const n = met.get(s.kind) ?? 0;
      met.set(s.kind, n + 1);
      return { ...s, shape: some[n % some.length], crown: null, slot: 0, shade: null, shadeSlot: 0, shadeTo: -1 };
    });
    this.inShade = new InShade(trees, light.sun);
    this.lots = bySquare(trees, LOT_M).map((mine) => {
      const box = boxRound(mine);
      return { trees: mine, box, ball: box.getBoundingSphere(new THREE.Sphere()), hidden: { yes: false, judged: -1, again: 0 }, seen: false, shades: false, level: -1, shade: -1 };
    });
    this.group.add(this.crowns, ...this.shades);
  }

  /** What the different looks of a kind are drawn in: from far off they're all alike. */
  private shapesFor(looks: Look[]): Shape[] {
    const alike = 5;
    const stand = (look: Look, level: Level | Shade, mat: THREE.Material, end: number, to: THREE.Group) => {
      const casts = to !== this.crowns;
      const s = new Stand(look(level).shape(), mat, end, casts, !casts && !!this.light && (level as Level) <= SHADED);
      this.stands.push(s);
      to.add(s.mesh);
      return s;
    };
    const crowns: Stand[][] = [];
    return looks.map((look, i) => {
      crowns[i] = [];
      for (let level = this.first as number; level < ENDS.length; level++) crowns[i][level] = i && level >= alike ? crowns[0][level] : stand(look, level as Level, level <= SHADED ? this.greens.near : level < PICTURED ? this.greens.mid : this.greens.far, Math.min(NEVER_M, ENDS[level]), this.crowns);
      return { crowns: crowns[i], shades: this.light ? (['shade', 'far shade'] as const).map((s, k) => stand(look, s, this.greens.far, NEVER_M, this.shades[k])) : [] };
    });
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
    const { around, light, first, sharp } = this;
    if (around.from.distanceTo(position) + hazeM - around.hazeM >= AROUND_M) {
      around.from.copy(position);
      around.hazeM = hazeM;
      around.lots = this.lots.filter((lot) => lot.seen || lot.shades || lot.ball.center.distanceTo(position) - lot.ball.radius < hazeM + AROUND_M);
    }
    const nearM = ENDS[1] * sharp;
    for (const lot of around.lots) {
      const { center, radius } = lot.ball;
      const away = center.distanceTo(position) - radius;
      if (away >= hazeM && !lot.seen && !lot.shades) continue;
      const inView = away < hazeM && this.view.sees(lot.ball);
      const flat = Math.sqrt((center.x - x) ** 2 + (center.z - z) ** 2);
      if (light && (lot.shades || away < SHADED_M)) {
        if (lot.shadow === undefined) lot.shadow = shadowEnd(lot.ball, light.sun, light.ground);
        this.shade(lot, away < SHADED_M && (inView || this.view.sees(lot.ball, lot.shadow!)), flat, moved);
      }
      const seen = inView && !(last && away >= BEHIND_M && this.hides(lot, last, level !== null));
      if (seen && away < nearM) {
        // some of those round you are out of view, and they have the most triangles
        for (const t of lot.trees) this.dress(t, this.view.holds(t.x, t.y + t.h * MIDDLE, t.z, t.h * t.girth * BALL + BALL_M) ? levelAt(ENDS, this.flatTo(t), sharp, first) : -1);
        lot.seen = true;
        lot.level = -1;
        continue;
      }
      if (seen === lot.seen && !(seen && moved)) continue;
      const [least, most] = [levelAt(ENDS, Math.max(0, flat - radius), sharp, first), levelAt(ENDS, flat + radius, sharp, first)];
      const all = !seen ? -1 : least === most ? least : -1;
      if (seen && lot.seen && all >= 0 && all === lot.level) continue;
      for (const t of lot.trees) this.dress(t, !seen ? -1 : all >= 0 ? all : levelAt(ENDS, this.flatTo(t), sharp, first));
      lot.seen = seen;
      lot.level = all;
    }
    for (const stand of this.stands) stand.send();
  }

  /** how far off it is from above */
  private flatTo({ x, z }: Tree) {
    const { x: fx, z: fz } = this.seenFrom!;
    return Math.sqrt((x - fx) ** 2 + (z - fz) ** 2);
  }

  /** Draw a tree in this shape, or not at all. */
  private dress(t: Tree, level: number) {
    const want = level < 0 ? null : t.shape.crowns[level];
    if (want === t.crown) return;
    if (t.shadeTo < 0) t.shadeTo = this.inShade.upTo(t);
    t.crown?.remove(t);
    want?.add(t);
  }

  /** And the shadows of a lot, if they show. */
  private shade(lot: Lot, seen: boolean, flat: number, moved: boolean) {
    if (seen === lot.shades && !(seen && moved)) return;
    const { radius } = lot.ball;
    const [least, most] = [levelAt(SHADE_ENDS, Math.max(0, flat - radius), 1, 0), levelAt(SHADE_ENDS, flat + radius, 1, 0)];
    const all = !seen ? -1 : least === most ? least : -1;
    if (seen && lot.shades && all >= 0 && all === lot.shade) return;
    for (const t of lot.trees) {
      const want = !seen ? null : t.shape.shades[all >= 0 ? all : levelAt(SHADE_ENDS, this.flatTo(t), 1, 0)];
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
    this.first = LOW;
    this.light = undefined;
    for (const lot of this.lots) {
      for (const t of lot.trees) t.shade?.remove(t);
      lot.shades = false;
    }
    this.lookAgain();
  }
}
