/**
 * Smoke and steam: from chimneys and fires, over a hot spring, and the train's. A puff is a square that always faces you,
 * on which a ball is drawn, with the billows that clouds have (clouds.ts), lit from the side the sun is on. It rises,
 * spreads, goes with the wind and comes apart. The graphics card works all that out from the time, so nothing here goes
 * through them one by one, and all the smoke there is, is drawn in one go.
 */
import * as THREE from 'three/webgpu';
import { billowsAt } from './clouds';
import { FIRE } from './lights';
import { extend } from './shaders';
import { ownOf, SEEN_THROUGH, Swarm } from './swarm';
import { attribute, cameraViewMatrix, cameraWorldMatrix, clamp, cos, diffuseColor, dot, floor, Fn, fract, max, mix, normalize, paint, positionGeometry, select, sin, smoothstep, sqrt, varyingProperty, vec2, vec3, vec4, type Val } from './tsl';
import { DOWNWIND } from './wind';

/** What kind of smoke it is. */
export interface Puffs {
  /** how far they get from their middle to their edge, and how high they rise (m) */
  size: number;
  rise: number;
  /** 0…1 */
  thick: number;
  /** how long each takes (s), and how many there are in the air */
  life: number;
  puffs: number;
  /** 1 is white */
  tone: number;
  /** they come up this far round the spot (m) */
  spread?: number;
  /** a fire under it lights it up this much, 0…1 */
  lit?: number;
  /** mist: large from the start, with soft edges, and so much as high as it's wide */
  flat?: number;
}
export interface Plume extends Puffs {
  at: THREE.Vector3;
}
export const CHIMNEY: Puffs = { size: 1.5, rise: 10, thick: 0.6, life: 9, puffs: 16, tone: 0.95 };
/** a sawmill's burner */
export const BURNER: Puffs = { size: 2.6, rise: 16, thick: 0.75, life: 10, puffs: 22, tone: 0.8 };
export const CAMPFIRE: Puffs = { size: 0.75, rise: 6, thick: 0.36, life: 6, puffs: 14, tone: 0.7, lit: 1 };
export const INCENSE: Puffs = { size: 0.6, rise: 5, thick: 0.46, life: 8, puffs: 22, tone: 1 };
/** off a hot spring */
export const STEAM: Puffs = { size: 3.6, rise: 2.4, thick: 0.3, life: 11, puffs: 24, tone: 1, spread: 8.5, flat: 0.5 };
/** the train's, each of which stays where it came out */
export const ENGINE: Puffs = { size: 3.2, rise: 7, thick: 0.8, life: 5, puffs: 1, tone: 1 };

/** it's seen up to here (m) */
const SEEN_M = 900;
/** at most so many puffs, and so many more that come out only once */
const MOST = 480;
const ONCE = 64;
/** on low graphics there's this much of both */
const LOW = 0.35;
/** how far the wind takes them along while they rise 1 m */
const LEANS = 0.62;
/** how large its billows are: so much of the clouds' picture goes into half a puff */
const BILLOWS = 0.3;

/** each puff of a plume: where it comes out and when, its size, rise, thickness and life, and a number of its own, its tone, how it's lit, and 1 if it comes out only once, or below 0 how flat it is */
function* squares({ at, size, rise, thick, life, puffs, tone, spread = 0, lit = 0, flat = 0 }: Plume) {
  const own = ownOf(at);
  for (let i = 0; i < puffs; i++) {
    const [turn, out] = [i * 2.4, spread * Math.sqrt((i + 0.5) / puffs)];
    // not all of a village's chimneys in step
    yield [at.x + Math.cos(turn) * out, at.y, at.z + Math.sin(turn) * out, i / puffs + own, size, rise, thick, life, (i * 0.618 + own) % 1, tone, lit, -flat];
  }
}

export class Smoke {
  private swarm: Swarm<Plume>;
  private next = 0;

  /** `time` is a `shared` value (s), and `sun` which way that is */
  constructor(
    private time: Val,
    sun: THREE.Vector3,
    low = false,
  ) {
    const share = low ? LOW : 1;
    this.swarm = new Swarm(this.material(sun), {
      name: 'plumes',
      scaled: (p, by) => ({ ...p, size: p.size * by, rise: p.rise * by, spread: (p.spread ?? 0) * by }),
      squares,
      count: (p) => p.puffs,
      most: MOST * share,
      seenM: SEEN_M * share,
      // long gone, until there's a train
      own: Array.from({ length: ONCE }, () => [0, 0, 0, -1e6, 1, 1, 1, 1, 0, 1, 0, 1]),
    });
    // over the water and the light on the ground
    this.mesh.renderOrder = 3;
  }

  get mesh() {
    return this.swarm.mesh;
  }
  /** Note where it comes from on what's in `o`: see `Kit.smokes`. */
  take(o: THREE.Object3D) {
    this.swarm.take(o);
  }
  update(from: THREE.Vector3) {
    this.swarm.update(from);
  }

  /** Let one puff out at a spot in the world, now, `by` times as large as usual. */
  puff(at: THREE.Vector3, { size, rise, thick, life, tone, lit = 0 }: Puffs, by = 1) {
    const i = this.next++ % ONCE;
    this.swarm.set(i, [at.x, at.y, at.z, this.time.value, size * by, rise, thick, life, (this.next * 0.618) % 1, tone, lit, 1]);
  }

  private material(sun: THREE.Vector3) {
    /** across it, -1…1 each way, a number of its own, and how much of its life is over */
    const drawn = varyingProperty('vec4', 'puff');
    /** how much of it shows, how light it is, how much a fire lights it, and how soft its edges are */
    const looks = varyingProperty('vec4', 'puffLooks');
    const mat = new THREE.MeshLambertMaterial({ ...SEEN_THROUGH });
    const placed = Fn(() => {
      const [at, how, own] = ['a', 'b', 'c'].map((name) => attribute(name, 'vec4'));
      const turns = this.time.div(how.w).add(at.w).toVar();
      const once = own.w.greaterThan(0.5);
      const mist = own.w.lessThan(0);
      const age = select(once, this.time.sub(at.w).div(how.w), fract(turns)).toVar();
      const u = clamp(age, 0, 1).toVar();
      const seed = select(once, own.x, fract(own.x.add(floor(turns).mul(0.381)))).toVar();
      const rise = how.y;
      // the train's shoot up and spread out at once, as it leaves them behind
      const grown = select(once, sqrt(u), u).toVar();
      const risen = select(once, grown, u.mul(sqrt(sqrt(u)))).mul(rise);
      const along = u.mul(sqrt(u)).mul(rise).mul(seed.mul(0.4).add(LEANS - 0.2)).toVar();
      const aside = u.mul(rise).mul(0.075).toVar();
      const mid = at.xyz.add(vec3(along.mul(DOWNWIND[0]).add(sin(u.mul(5).add(seed.mul(40))).mul(aside)), risen, along.mul(DOWNWIND[1]).add(cos(u.mul(4.3).add(seed.mul(57))).mul(aside))));
      const shows = how.z.mul(smoothstep(0, 0.05, u)).mul(smoothstep(0.3, 1, u).oneMinus()).toVar();
      // those that don't show aren't drawn
      const half = how.x.mul(mix(select(mist, 0.6, 0.26), 1, grown)).mul(seed.mul(0.4).add(0.8)).mul(select(shows.greaterThan(0.004), 1, 0)).toVar();
      drawn.assign(vec4(positionGeometry.xy, seed, u));
      looks.assign(vec4(shows, own.y, own.z.mul(u.oneMinus()).mul(u.oneMinus()), select(mist, 1, 0.45)));
      return mid.add(cameraWorldMatrix.mul(vec4(positionGeometry.xy.mul(vec2(half, half.mul(select(mist, own.w.negate(), 1)))), 0, 0)).xyz);
    })();
    // which way the ball looks, as the camera sees it
    const way: Val = vec3(0).toVar();
    const toSun = (): Val => cameraViewMatrix.mul(vec4(vec3(sun.x, sun.y, sun.z), 0)).xyz;
    return extend(mat, 'smoke', {
      placed,
      colored() {
        const [seed, u] = [drawn.z, drawn.w];
        const deep = sqrt(max(dot(drawn.xy, drawn.xy).oneMinus(), 0)).toVar();
        way.assign(vec3(drawn.xy, deep));
        const at = way.mul(BILLOWS).add(vec3(seed.mul(7.1), seed.mul(3.7).sub(u.mul(0.1)), seed.mul(5.3).add(u.mul(0.16)))).toVar();
        const lump = billowsAt(at).toVar();
        // it's in the sun where there's less of it that way
        const open = lump.sub(billowsAt(at.add(toSun().mul(0.045)))).toVar();
        const body = deep.sub(lump.oneMinus().mul(mix(0.8, 1.5, u)));
        diffuseColor.a.mulAssign(smoothstep(0, looks.w, body).mul(looks.x));
        diffuseColor.rgb.mulAssign(looks.y.mul(clamp(open.mul(1.5).add(0.94), 0.6, 1.25)));
      },
      // light goes some way into it, and round it
      faces: () => normalize(way.add(toSun().mul(0.55))),
      outgoing: (light) => light.add(paint(FIRE.color).mul(looks.z).mul(0.5)),
    });
  }
}
