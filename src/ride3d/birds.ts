/**
 * Draws a world's birds (flocks.ts): all of a kind at once, wherever they are. Only those near you are worked out: where each
 * is, which way it goes, how it leans and how it holds its wings. The graphics card does the rest, from those few numbers.
 */
import * as THREE from 'three/webgpu';
import { birdShape, spanOf, type BirdKind } from './birdShapes';
import { lively } from './effects';
import { beatAt, flownUp, MEETS_SEC, type Beat } from './flight';
import type { Flock } from './flocks';
import { extend } from './shaders';
import { smooth } from './terrain';
import { attribute, cameraViewMatrix, cos, cross, diffuseColor, Fn, mat3, normalize, positionGeometry, select, sin, varying, varyingProperty, vec3 } from './tsl';

/** a bird is drawn up to so many times as far off as it's wide, where it's a few pixels small, and gets smaller over the last part of that */
const SEEN = 190;
const FADES = 0.25;
/** a swarm so many times further, where each is only a speck */
const SWARM_SEEN = 1.7;
/** those that cross the road do so when you're this far from there (m) */
const MEET_M = 115;
/** and they may hurry, or take their time, by this much to be there */
const HURRY = 0.25;
/** they're back where they sat once you're this far off (m) */
const BACK_M = 320;
/** the last to take off does so this long after the first (s) */
const SLOW_SEC = 0.7;
/** where it was and will be this long before and after says which way a bird goes, and how it leans (s) */
const LOOK_SEC = 0.22;
/** they look up from the ground while you're this many times as far off as what makes them leave */
const WARY = 1.6;
/** sitting they hold themselves this far upright (rad) */
const UPRIGHT = 0.38;

/** numbers for each bird: where it is and how large; which way it goes and how far it leans to its right; how far up both parts of its wings are, how far out it holds them (0…1), and how light it is */
const EACH = 12;
const [ATS, WAYS, WINGS] = ['bird_at', 'bird_way', 'bird_wings'];

const facing = varyingProperty('vec3', 'bird_facing');
const flown = Fn(() => {
  const [at, way, wings, wing] = [attribute(ATS, 'vec4'), attribute(WAYS, 'vec4'), attribute(WINGS, 'vec4'), attribute('wing', 'vec3')];
  const [p, n] = [positionGeometry, attribute('normal', 'vec3')];
  const side = select(p.x.lessThan(0), -1, 1);
  const [inner, outer, spread] = [wings.x, wings.y, wings.z];
  const x = p.x.add(side.mul(spread).mul(wing.x.mul(cos(inner)).add(wing.y.mul(cos(outer)))));
  // legs fold away when it flies
  const y = p.y.add(spread.mul(wing.x.mul(sin(inner)).add(wing.y.mul(sin(outer))))).sub(wing.z.mul(spread.oneMinus()));
  const bent = select(wing.y.greaterThan(0), outer, select(wing.x.greaterThan(0), inner, 0)).toVar();
  const nx = n.x.sub(side.mul(sin(bent)).mul(n.y));
  const ny = n.y.mul(cos(bent));
  // to its left, and up from its back
  const flat = normalize(vec3(way.z, 0, way.x.negate())).toVar();
  const over = cross(way.xyz, flat).toVar();
  const [c, s] = [cos(way.w), sin(way.w)];
  const left = flat.mul(c).add(over.mul(s)).toVar();
  const up = over.mul(c).sub(flat.mul(s)).toVar();
  facing.assign(mat3(cameraViewMatrix).mul(left.mul(nx).add(up.mul(ny)).add(way.xyz.mul(n.z))));
  return at.xyz.add(left.mul(x).add(up.mul(y)).add(way.xyz.mul(p.z)).mul(at.w));
})();

const feathered = () =>
  extend(lively(new THREE.MeshLambertMaterial({ vertexColors: true })), 'bird', {
    placed: flown,
    faces: () => normalize(facing),
    colored: () => diffuseColor.rgb.mulAssign(varying(attribute(WINGS, 'vec4').w)),
  });

/** All there are of a kind, drawn at once. */
class Draw {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.InstancedBufferGeometry;
  private all: THREE.InstancedInterleavedBuffer;
  private n = 0;

  constructor(kind: BirdKind, room: number, mat: THREE.Material) {
    const shape = birdShape(kind);
    const g = (this.geometry = new THREE.InstancedBufferGeometry());
    g.setIndex(shape.index);
    for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
    this.all = new THREE.InstancedInterleavedBuffer(new Float32Array(room * EACH), EACH);
    this.all.setUsage(THREE.DynamicDrawUsage);
    [ATS, WAYS, WINGS].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.all, 4, k * 4)));
    // so that its shader is there before the first of them is: one of no size, at first
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, mat);
    // they're all over the place
    this.mesh.frustumCulled = false;
  }

  start() {
    this.n = 0;
  }
  /** One more: where, how large, which way it goes, how far it leans, how it holds its wings, how far out it does so, and how light it is. */
  add(at: THREE.Vector3, size: number, way: THREE.Vector3, lean: number, wings: Beat, out: number, shade: number) {
    const { array } = this.all;
    const k = this.n++ * EACH;
    array[k] = at.x;
    array[k + 1] = at.y;
    array[k + 2] = at.z;
    array[k + 3] = size;
    array[k + 4] = way.x;
    array[k + 5] = way.y;
    array[k + 6] = way.z;
    array[k + 7] = lean;
    array[k + 8] = wings.inner;
    array[k + 9] = wings.outer;
    array[k + 10] = out;
    array[k + 11] = shade;
  }
  done() {
    this.mesh.visible = this.n > 0;
    this.geometry.instanceCount = this.n;
    if (!this.n) return;
    this.all.clearUpdateRanges();
    this.all.addUpdateRange(0, this.n * EACH);
    this.all.needsUpdate = true;
  }
}

/** Math.hypot, which some browsers are slow at, and clean up after. */
const apart = (x: number, z: number) => Math.sqrt(x * x + z * z);

/** One of the flocks, on its way: where its birds are, by the time alone. */
export class Flight {
  near = false;
  /** how far along its way it is (m) */
  s = 0;
  /** when it took off from where it sat, if it did */
  up: number | null = null;
  /** which way the flock goes where one of them last was */
  readonly way = new THREE.Vector3();
  /** its birds are drawn up to this far off (m) */
  readonly seenM: number;
  private joined = new THREE.Vector3();

  constructor(readonly flock: Flock) {
    this.seenM = SEEN * spanOf(flock.kind) * flock.size * (flock.swarms ? SWARM_SEEN : 1);
  }

  /** When the i-th took off: not all at once. */
  leftAt(i: number) {
    return this.up === null ? Infinity : this.up + this.flock.birds[i].own * SLOW_SEC;
  }

  /** Where the i-th is `later` than `time` (s). */
  spot(i: number, time: number, later: number, out: THREE.Vector3) {
    const { flock, up } = this;
    if (!flock.sits) return this.inPlace(i, time + later, this.s + flock.pace * later, out);
    const since = time + later - this.leftAt(i);
    const from = flock.sits.at[i];
    if (up === null || since <= 0) return out.set(from[0], from[1], from[2]);
    this.inPlace(i, time + later, (time + later - up - MEETS_SEC) * flock.pace, this.joined);
    return flownUp(from, flock.sits.leaves[i], flock.pace, since, this.joined, out);
  }

  /** Where the i-th is when it's with the flock, and that has gone `s` meters. */
  private inPlace(i: number, time: number, s: number, out: THREE.Vector3) {
    const { loop, birds, swarms, strays } = this.flock;
    const { lag, own, side, rise } = birds[i];
    const { way } = this;
    loop.at(s - lag, out, way);
    let left = side;
    let up = rise;
    if (swarms) {
      // turned over about the way it goes, more here than there, and drawn out one way while it's pressed flat the other
      const a = 1.1 * Math.sin(time * 0.43 + lag * 0.06);
      const by = Math.exp(0.5 * Math.sin(time * 0.31 + lag * 0.05 + 1));
      left = (side * Math.cos(a) - rise * 1.6 * Math.sin(a)) * by;
      up = (rise * Math.cos(a) + side * 0.6 * Math.sin(a)) / by;
    }
    left /= apart(way.x, way.z) || 1;
    const t = (time * 2 * Math.PI) / strays.sec;
    const o = own * 40;
    out.x += way.z * left + strays.m * (0.65 * Math.sin(t * 0.93 + o) + 0.35 * Math.sin(t * 1.71 + o * 2.3));
    out.z += -way.x * left + strays.m * (0.65 * Math.sin(t * 1.07 + o * 1.7) + 0.35 * Math.sin(t * 1.57 + o * 3.1));
    out.y += up + strays.upM * (0.65 * Math.sin(t * 0.81 + o * 2.9) + 0.35 * Math.sin(t * 1.43 + o * 1.3));
    return out;
  }
}

const [BEFORE, NOW, AFTER, WAY, AHEAD, FROM] = Array.from({ length: 6 }, () => new THREE.Vector3());
const BEAT: Beat = { inner: 0, outer: 0, lift: 0 };
const FOLDED: Beat = { inner: 0, outer: 0, lift: 0 };

export class Birds {
  readonly group = new THREE.Group();
  readonly flights: Flight[];
  private draws = new Map<BirdKind, Draw>();

  constructor(flocks: Flock[]) {
    this.flights = flocks.map((f) => new Flight(f));
    const room = new Map<BirdKind, number>();
    for (const { kind, birds } of flocks) room.set(kind, (room.get(kind) ?? 0) + birds.length);
    const mat = feathered();
    for (const [kind, n] of room) this.draws.set(kind, new Draw(kind, n, mat));
    this.group.add(...[...this.draws.values()].map((d) => d.mesh));
  }

  /** Before each frame, with the camera in its place: the rider is at `rider`, going at `v` (m/s). */
  update(dt: number, time: number, rider: THREE.Vector3, v: number, camera: THREE.Camera) {
    for (const d of this.draws.values()) d.start();
    camera.getWorldDirection(AHEAD);
    for (const f of this.flights) if (this.goOn(f, dt, time, rider, v)) for (let i = 0; i < f.flock.birds.length; i++) this.draw(f, i, time, rider, v, camera.position);
    for (const d of this.draws.values()) d.done();
  }

  /** Move a flock on. Is it near enough to be seen? */
  private goOn(f: Flight, dt: number, time: number, rider: THREE.Vector3, v: number) {
    const { flock } = f;
    const { loop, sits, crosses } = flock;
    const off = sits && apart(sits.x - rider.x, sits.z - rider.z);
    if (off !== undefined && off > BACK_M) f.up = null;
    const near = apart(loop.middle[0] - rider.x, loop.middle[1] - rider.z) - loop.reach < f.seenM;
    if (!near) return (f.near = false);
    let { pace } = flock;
    if (off !== undefined && f.up === null && off < sits!.nearM + sits!.perPace * v) f.up = time;
    if (crosses) {
      const left = apart(crosses.x - rider.x, crosses.z - rider.z) - MEET_M;
      const sec = left / Math.max(v, 4);
      if (!f.near && left > 0) f.s = crosses.s - pace * sec;
      else if (left > 0 && f.s < crosses.s) pace *= Math.min(1 + HURRY, Math.max(1 - HURRY, (crosses.s - f.s) / sec / pace));
    }
    f.s += pace * dt;
    return (f.near = true);
  }

  /** There may be hundreds of them a frame: written so that none leaves anything to clean up. */
  private draw(f: Flight, i: number, time: number, rider: THREE.Vector3, v: number, eye: THREE.Vector3) {
    const { kind, size, tints, birds, sits, swarms } = f.flock;
    const { own } = birds[i];
    f.spot(i, time, 0, NOW);
    FROM.subVectors(NOW, eye);
    if (FROM.dot(AHEAD) < -2) return;
    const share = Math.min(1, (1 - FROM.length() / f.seenM) / FADES);
    if (share <= 0) return;
    const shade = tints[0] + (tints[1] - tints[0]) * own;
    const since = sits ? time - f.leftAt(i) : Infinity;
    const to = this.draws.get(kind)!;
    if (sits && since <= 0) {
      const at = sits.faces[i];
      const a = UPRIGHT - (sits.pecks && apart(sits.x - rider.x, sits.z - rider.z) > (sits.nearM + sits.perPace * v) * WARY ? pecking(time, own) : 0);
      to.add(NOW, sits.size * share, WAY.set(at[0] * Math.cos(a), Math.sin(a), at[1] * Math.cos(a)), 0, FOLDED, 0, shade);
      return;
    }
    let lean = 0;
    // specks go the way the swarm does
    if (swarms) WAY.copy(f.way);
    else {
      f.spot(i, time, -LOOK_SEC, BEFORE);
      f.spot(i, time, LOOK_SEC, AFTER);
      WAY.subVectors(AFTER, BEFORE);
      // how hard it's pulled to its right
      const pull = ((BEFORE.x + AFTER.x - 2 * NOW.x) * -WAY.z + (BEFORE.z + AFTER.z - 2 * NOW.z) * WAY.x) / (apart(WAY.x, WAY.z) || 1) / LOOK_SEC ** 2;
      lean = Math.min(1, Math.max(-1, Math.atan(pull / 9.8)));
    }
    WAY.y *= 0.7;
    WAY.normalize();
    let out = 1;
    let hard = 0;
    let ahead = 0;
    let large = size;
    if (sits) {
      out = smooth(since / 0.2);
      hard = 1 - smooth((since - 1.4) / 2.4);
      ahead = 1.6 * (1 - Math.exp(-since / 0.9));
      large = sits.size + (size - sits.size) * smooth(since / 5);
      // it turns from where it looked
      const k = smooth(since / 0.45);
      WAY.lerp(FROM.set(sits.faces[i][0], 0.4, sits.faces[i][1]), 1 - k).normalize();
      lean *= k;
    }
    beatAt(kind, time, own, BEAT, hard, ahead);
    NOW.y += BEAT.lift * (spanOf(kind) / 2) * large;
    to.add(NOW, large * share, WAY, lean, BEAT, out, shade);
  }
}

/** How far down a bird on the ground bends to pick something up (rad): a few times, and then it looks about. */
function pecking(time: number, own: number) {
  const busy = Math.sin(time * (0.9 + own * 0.5) + own * 40);
  return busy < 0 ? 0 : 1.05 * smooth(Math.sin(time * (7 + own * 2) + own * 17) + 0.4) * smooth(busy * 4);
}
