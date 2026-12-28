/** The ground up close: crisp color edges instead of smooth blends, and what grows and lies by the road. */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LandId } from '../game/routes';
import { small } from './effects';
import { manyLater } from './late';
import { cover, onBeach } from './groundCover';
import { rng } from './kit';
import { bareness, flowerShare, grassHeight, grassShare, snowiness } from './looks';
import { extend } from './shaders';
import { abs, attribute, cameraPosition, diffuseColor, distance, fwidth, max, mix, paint, positionWorld, select, sin, smoothstep, varying, type Val } from './tsl';
import { bedAt, clockNode, type Clock } from './water';
import type { Wind } from './wind';

/**
 * Give each triangle one flat color, instead of blending its three corners' colors: the same faceted look as the trees
 * and buildings, at no cost. Which corner it takes it from isn't the same everywhere, so they should all have the same.
 */
export function crisp<M extends THREE.Material>(mat: M): M {
  mat.userData.crisp = true;
  // three.js goes by the key to tell shaders apart, not by what's in userData
  return extend(mat, 'crisp', {});
}

/** the water laps up the shore between these heights over its level (m) */
const LAPS_M = [0.05, 0.24];
/** how tall the line of foam at its edge is, measured up the shore (m), and between which distances it goes (m) */
const FOAM_M = 0.045;
const FOAM_SEEN_M = [90, 260];

/**
 * Ground by water: crisp, with sand along the water's edge and mud under it, their edges following the height of the
 * ground (`above`, meters over the water at each corner) rather than its triangles. A beach has sand of its own
 * (groundCover.ts). The water laps at it all, with a line of foam along its edge and wet ground behind: drawn on the
 * ground, as that knows how high over the water it is.
 */
export function shoreline<M extends THREE.Material>(mat: M, clock: Clock): M {
  const time = clockNode(clock);
  return extend(crisp(mat), 'shoreline', {
    colored() {
      const above = varying(attribute('above', 'float'));
      // each triangle's own shade carries on into its sand
      const shade = varying(attribute('color', 'vec4')).setInterpolation('flat');
      const green = shade.g.mul(shade.g).div(shade.a.mul(shade.a));
      const sand = select(above.lessThan(-0.3), paint('#77754f'), paint('#cdbd8e')).mul(green.mul(0.5).add(0.86));
      // the grass grows further down to it in some places than in others
      const uneven = cover(positionWorld.xz.div(7.3)).a.sub(0.5).mul(0.2);
      diffuseColor.rgb.assign(select(above.add(uneven).lessThan(0.34).and(onBeach.not()), sand, diffuseColor.rgb));
      // it comes in here while it goes out a little further on
      const broad = cover(positionWorld.xz.div(60)).a;
      const up = mix(LAPS_M[0], LAPS_M[1], sin(time.mul(0.85).add(broad.mul(22))).mul(0.5).add(0.5)).toVar();
      const thin = max(fwidth(above), 0.004).toVar();
      // the shore is dark where it's still wet, and what has just run up it is as clear as the water it came from
      diffuseColor.rgb.mulAssign(smoothstep(0.02, 0.14, above.sub(up)).oneMinus().mul(0.3).oneMinus());
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, bedAt(positionWorld.xz), smoothstep(0, thin.add(0.01), up.sub(above))));
      const line = (at: Val, tall: number) => smoothstep(tall, thin.add(tall), abs(above.sub(at))).oneMinus();
      // what the last one left behind comes apart a little further out
      const lace = cover(positionWorld.xz.div(2.3)).g.mul(0.6).add(broad.mul(0.4)).toVar();
      const foam = max(line(up, FOAM_M).mul(smoothstep(0.26, 0.46, lace)), line(up.mul(0.45), FOAM_M * 0.6).mul(smoothstep(0.46, 0.62, lace)).mul(0.6));
      const seen = smoothstep(FOAM_SEEN_M[0], FOAM_SEEN_M[1], distance(positionWorld, cameraPosition)).oneMinus();
      diffuseColor.rgb.assign(mix(diffuseColor.rgb, paint('#f6faf8'), foam.mul(seen).mul(0.92)));
    },
  });
}

interface Flora {
  /** grass colors; lighter than the ground, or it wouldn't show */
  grass: string[];
  flowers: string[];
  /** low leaves, and pebbles */
  leaf: string;
  stone: string;
}

const FLORA: Record<LandId, Flora> = {
  // daisies, buttercups and campion
  valley: { grass: ['#6fb84e', '#8ecb58', '#5aa548'], flowers: ['#ffffff', '#ffdc4a', '#f08fb8'], leaf: '#4f9440', stone: '#a39c8e' },
  // poppies, ox-eye daisies and hawkbit in dry downland grass
  rolling: { grass: ['#b9bd58', '#d3c670', '#9db04c'], flowers: ['#ef4a35', '#fff8e6', '#ffd23f'], leaf: '#8c9a42', stone: '#cbc3ae' },
  // heather and tormentil in bleached mountain grass
  emberwood: { grass: ['#d2b25a', '#b9a04a', '#e0c273'], flowers: ['#c77ae0', '#e3a0ea', '#ffb52e'], leaf: '#a98f45', stone: '#958d83' },
  // daisies, bellflowers and globeflowers on the lake's banks
  lake: { grass: ['#7dbb55', '#97cc62', '#62a94c'], flowers: ['#ffffff', '#7f8ff0', '#ffdc4a'], leaf: '#54963f', stone: '#a5a199' },
  // white and pink cosmos, and irises, in fresh grass
  jade: { grass: ['#74b955', '#93c85e', '#58a34f'], flowers: ['#ffffff', '#f3a5c4', '#8d7fe6'], leaf: '#3f8a45', stone: '#a7a39a' },
};

/** high on an alpine route the grass is bleached, then frosted */
const BLEACHED = new THREE.Color('#cbbd98');
const FROSTED = new THREE.Color('#e6ecf4');

/** tufts are planted in pieces this long, so those behind you or far off aren't drawn (m) */
const PIECE_M = 100;
/** too small to see beyond this (m) */
const SEEN_M = 320;
/** a piece's clumps, the tufts in each, and how many of those have a flower */
const CLUMPS = 110;
const TUFTS = 7;
const BLOOMS = 3;
/** leaves and pebbles lie low, so they're too small to see a good deal sooner (m) */
const LOW_SEEN_M = 150;
/** a piece's patches of low leaves, and the plants in each; and its pebbles */
const PATCHES = 52;
const LEAVES = 5;
const PEBBLES = 170;

/** seven blades leaning outwards; lit from above on both sides, so they match the ground they stand on */
function tuftShape() {
  const pos: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = 0.1 + (i % 3) * 0.07;
    const lean = r + 0.12 + (i % 2) * 0.1;
    const h = 0.34 + ((i * 5) % 4) * 0.09;
    const [l, m, tip] = [
      [c * r - s * 0.06, 0, s * r + c * 0.06],
      [c * r + s * 0.06, 0, s * r - c * 0.06],
      [c * lean, h, s * lean],
    ];
    pos.push(...l, ...m, ...tip, ...m, ...l, ...tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  return g;
}

/** an open flower on a stalk, looking up and a little to the side; its shades multiply the flower's own color */
function flowerShape() {
  const shade = (geo: THREE.BufferGeometry, r: number, gr: number, b: number) => {
    const g = geo.toNonIndexed();
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    // lit from above all over, like the grass, or its shaded side would look black
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0, 1, 0]).flat(), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [r, gr, b]).flat(), 3));
    return g;
  };
  const head = [
    // the cup from below, the open face, and a darker eye
    shade(new THREE.ConeGeometry(0.1, 0.06, 6, 1, true).rotateX(Math.PI).translate(0, -0.03, 0), 0.8, 0.8, 0.8),
    shade(new THREE.ConeGeometry(0.1, 0.012, 6, 1, true).translate(0, 0.006, 0), 1, 1, 1),
    shade(new THREE.ConeGeometry(0.036, 0.03, 5, 1, true).translate(0, 0.02, 0), 0.75, 0.5, 0.12),
  ].map((g) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(0.45).setPosition(0, 0.56, 0.02)));
  return mergeGeometries([...head, shade(new THREE.CylinderGeometry(0.009, 0.012, 0.54, 3, 1, true).translate(0, 0.26, 0), 0.3, 0.42, 0.16)]);
}

/** six broad leaves lying open, like dock or plantain; seen from above, and lit so on both sides */
function rosette() {
  const pos: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [r, w] = [0.15 + (i % 3) * 0.035, 0.055];
    const [root, tip] = [[0, 0.02, 0], [c * r, 0.05, s * r]];
    const [l, m] = [-w, w].map((x) => [c * r * 0.6 + s * x, 0.08, s * r * 0.6 - c * x]);
    pos.push(...root, ...l, ...m, ...l, ...tip, ...m, ...root, ...m, ...l, ...l, ...m, ...tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

export interface MeadowOpts {
  id: LandId;
  lengthM: number;
  /** the middle of the road at distance d */
  at: (d: number) => { x: number; z: number };
  /** the ground's own point beside the road, `l` meters to the right at distance d; null where nothing grows */
  ground: (d: number, l: number) => THREE.Vector3 | null;
  /** on an alpine route, how far up a height is (looks.ts): the grass thins out and pales on the way to the snow */
  climbed?: (y: number) => number;
  /** what bends it, if anything */
  wind?: Wind;
}

/** the kinds of thing that grow and lie there, and how many of each a piece has at most */
const KINDS = ['grass', 'flowers', 'leaves', 'pebbles'] as const;
type Kind = (typeof KINDS)[number];
const MOST: Record<Kind, number> = { grass: CLUMPS * TUFTS, flowers: CLUMPS * BLOOMS, leaves: PATCHES * LEAVES, pebbles: PEBBLES };
const isLow = (k: Kind) => k === 'leaves' || k === 'pebbles';
/** pieces are planted this much sooner than they're seen, and kept for this much longer (m); for so long in a frame (ms) */
const AHEAD_M = 70;
const KEPT_M = 105;
const PLANT_MS = 0.8;
/** farther than this from where you were, everything is planted at once (m) */
const ELSEWHERE_M = 60;

/** One piece's place among the instances of a kind. */
interface Bed {
  piece: number;
  /** nothing of it shows until it's all there */
  done: boolean;
  /** does anything grow there? In a town nothing does */
  some?: boolean;
}

/** All there is of one kind, near the camera: `MOST` for each bed, those not in use with no size. */
class Growth {
  readonly mesh: THREE.InstancedMesh;
  readonly beds: (Bed | undefined)[] = [];

  constructor(geometry: THREE.BufferGeometry, mat: THREE.Material, readonly most: number, beds: number) {
    this.mesh = manyLater(geometry, mat, most * beds, true);
    this.mesh.receiveShadow = true;
    // only what's near is there at all
    this.mesh.frustumCulled = false;
    this.counted();
  }

  /** Send the graphics card what's in a bed now. */
  sow(bed: number) {
    const { mesh, most } = this;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
      a.addUpdateRange(bed * most * a.itemSize, most * a.itemSize);
      a.needsUpdate = true;
    }
    this.counted();
  }
  counted() {
    this.mesh.count = this.beds.reduce((n, b, i) => (b?.done && b.some ? i + 1 : n), 0) * this.most;
    this.mesh.visible = this.mesh.count > 0;
  }
  clear(bed: number) {
    this.beds[bed] = undefined;
    (this.mesh.instanceMatrix.array as Float32Array).fill(0, bed * this.most * 16, (bed + 1) * this.most * 16);
    this.sow(bed);
  }
}

/**
 * Tufts of grass with flowers among them, thickest near the road and thinning out by 30 m, and low leaves and pebbles
 * closer in. A long road has a million, so they're planted as you come to them, and those behind you make room for more:
 * the same ones every time.
 */
export class Meadow {
  readonly group = new THREE.Group();
  private growth: Record<Kind, Growth>;
  private mids: { x: number; z: number }[];
  private planting?: Generator<void, void>;
  private from?: { x: number; z: number };
  private tones: THREE.Color[];
  private blooms: THREE.Color[];
  private flora: Flora;
  private piece: number;

  constructor(private o: MeadowOpts) {
    const { id, lengthM, wind } = o;
    this.flora = FLORA[id];
    this.tones = this.flora.grass.map((h) => new THREE.Color(h));
    this.blooms = this.flora.flowers.map((h) => new THREE.Color(h));
    const n = Math.max(1, Math.floor(lengthM / PIECE_M));
    this.piece = lengthM / n;
    this.mids = Array.from({ length: n }, (_, i) => o.at((i + 0.5) * this.piece));
    const [beds, lowBeds] = [this.mostNear(false), this.mostNear(true)];
    const sway = (mat: THREE.Material) => small(wind?.grass(mat) ?? mat);
    this.growth = {
      grass: new Growth(tuftShape(), sway(new THREE.MeshLambertMaterial()), MOST.grass, beds),
      flowers: new Growth(flowerShape(), sway(new THREE.MeshLambertMaterial({ vertexColors: true })), MOST.flowers, beds),
      leaves: new Growth(rosette(), small(new THREE.MeshLambertMaterial()), MOST.leaves, lowBeds),
      pebbles: new Growth(new THREE.IcosahedronGeometry(0.13, 0).scale(1, 0.55, 0.8).deleteAttribute('uv'), small(new THREE.MeshLambertMaterial({ flatShading: true })), MOST.pebbles, lowBeds),
    };
    this.group.add(...KINDS.map((k) => this.growth[k].mesh));
  }

  /** As many pieces as are ever kept at once, wherever on the road you are: up a zigzag that's more than twice as many as elsewhere. */
  private mostNear(low: boolean) {
    const from = Array.from({ length: this.mids.length * 2 + 1 }, (_, i) => this.o.at((i / 2) * this.piece));
    return Math.max(...from.map(({ x, z }) => this.mids.filter((_, i) => this.near(i, x, z, low, KEPT_M)).length));
  }

  /** Plant what's coming near, and dig up what's far behind. */
  update(x: number, z: number) {
    const jumped = !this.from || Math.hypot(x - this.from.x, z - this.from.z) > ELSEWHERE_M;
    this.from = { x, z };
    if (jumped) this.planting = undefined;
    const until = performance.now() + (jumped ? Infinity : PLANT_MS);
    this.planting ??= this.next(x, z);
    while (this.planting) {
      if (this.planting.next().done) this.planting = undefined;
      if (performance.now() > until) return;
    }
  }

  /** Is anything of a piece near enough to be seen, from (x, z)? */
  private near(i: number, x: number, z: number, low: boolean, ahead = 0) {
    const { x: mx, z: mz } = this.mids[i];
    return Math.hypot(mx - x, mz - z) < (low ? LOW_SEEN_M : SEEN_M) + ahead;
  }

  private *next(x: number, z: number) {
    for (const low of [false, true]) {
      const kinds = KINDS.filter((k) => isLow(k) === low);
      const { beds, mesh, most } = this.growth[kinds[0]];
      const room = mesh.instanceMatrix.count / most;
      for (let b = 0; b < room; b++) if (beds[b] && !(beds[b]!.done && this.near(beds[b]!.piece, x, z, low, KEPT_M))) for (const k of kinds) this.growth[k].clear(b);
      const wanted = this.mids.map((_, i) => i).filter((i) => this.near(i, x, z, low, AHEAD_M) && !beds.some((b) => b?.piece === i));
      const far = (i: number) => Math.hypot(this.mids[i].x - x, this.mids[i].z - z);
      for (const i of wanted.sort((a, b) => far(a) - far(b))) {
        const free = Array.from({ length: room }, (_, b) => b).find((b) => !beds[b]);
        if (free === undefined) break;
        for (const k of kinds) this.growth[k].beds[free] = { piece: i, done: false };
        const grown: Partial<Record<Kind, number>> = yield* low ? this.strew(i, free) : this.plant(i, free);
        for (const k of kinds) {
          Object.assign(this.growth[k].beds[free]!, { done: true, some: !!grown[k] });
          this.growth[k].sow(free);
        }
        yield;
      }
    }
  }

  private *plant(i: number, bed: number) {
    const { ground, climbed } = this.o;
    const { tones, blooms, piece } = this;
    const rand = seeded(i, 77);
    const { grass, flowers } = this.growth;
    let [ng, nf] = [bed * MOST.grass, bed * MOST.flowers];
    for (let k = 0; k < CLUMPS; k++) {
      if (k % 8 === 7) yield;
      const d = (i + rand()) * piece;
      const side = rand() < 0.5 ? -1 : 1;
      const l = 4.7 + rand() ** 1.7 * 26;
      // one kind of flower to a clump, and none in some
      const kind = blooms[Math.floor(rand() * blooms.length)];
      const flowery = rand() < 0.6;
      for (let j = 0; j < TUFTS; j++) {
        const p = ground(d + (rand() - 0.5) * 5, side * Math.max(4.2, l + (rand() - 0.5) * 4));
        const [turn, size, tone, dim] = [rand() * Math.PI * 2, 0.75 + rand() * 0.75, Math.floor(rand() * tones.length), 0.86 + rand() * 0.24];
        const [luck, bloomLuck] = [rand(), rand()];
        if (!p) continue;
        const high = climbed?.(p.y) ?? 0;
        if (luck > grassShare(high)) continue;
        p.y -= 0.03;
        grass.mesh.setMatrixAt(ng, M.compose(p, Q.setFromAxisAngle(UP, turn), S.setScalar(size * grassHeight(high))));
        grass.mesh.setColorAt(ng++, C.copy(tones[tone]).lerp(BLEACHED, bareness(high) * 0.5).lerp(FROSTED, snowiness(high) * 0.25).multiplyScalar(dim));
        if (!flowery || j >= BLOOMS || bloomLuck > flowerShare(high)) continue;
        flowers.mesh.setMatrixAt(nf, M.scale(S.setScalar(0.95)));
        flowers.mesh.setColorAt(nf++, kind);
      }
    }
    return { grass: ng - bed * MOST.grass, flowers: nf - bed * MOST.flowers };
  }

  private *strew(i: number, bed: number) {
    const { ground, climbed } = this.o;
    const { flora, piece } = this;
    const lie = seeded(i, 78);
    const { leaves, pebbles } = this.growth;
    let [nl, np] = [bed * MOST.leaves, bed * MOST.pebbles];
    const set = (mesh: THREE.InstancedMesh, at: number, p: THREE.Vector3, size: number, color: string, dim: number) => {
      mesh.setMatrixAt(at, M.compose(p, Q.setFromAxisAngle(UP, lie() * Math.PI * 2), S.setScalar(size)));
      mesh.setColorAt(at, C.set(color).multiplyScalar(dim));
    };
    for (let k = 0; k < PATCHES; k++) {
      if (k % 10 === 9) yield;
      const [d, side, l] = [(i + lie()) * piece, lie() < 0.5 ? -1 : 1, 4.9 + lie() ** 1.8 * 16];
      for (let j = 0; j < LEAVES; j++) {
        const p = ground(d + (lie() - 0.5) * 2.6, side * Math.max(4.6, l + (lie() - 0.5) * 2.2));
        const [size, dim, luck] = [0.8 + lie() * 1.1, 0.85 + lie() * 0.4, lie()];
        if (p && luck < flowerShare(climbed?.(p.y) ?? 0)) set(leaves.mesh, nl++, p, size, flora.leaf, dim);
      }
    }
    // most of them where the gravel is
    for (let k = 0; k < PEBBLES; k++) {
      if (k % 50 === 49) yield;
      const p = ground((i + lie()) * piece, (lie() < 0.5 ? -1 : 1) * (4.05 + lie() ** 3 * 9));
      const [size, dim, luck] = [0.5 + lie() ** 2 * 1.5, 0.78 + lie() * 0.35, lie()];
      if (p && luck > snowiness(climbed?.(p.y) ?? 0) * 0.9) set(pebbles.mesh, np++, p, size, flora.stone, dim);
    }
    return { leaves: nl - bed * MOST.leaves, pebbles: np - bed * MOST.pebbles };
  }
}

const [M, Q, S, UP, C] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Color()];

/** luck of its own for each piece, so that it comes out the same whenever it's planted */
const seeded = (i: number, seed: number) => rng(Math.imul(i + 1, 2654435761) + seed);
