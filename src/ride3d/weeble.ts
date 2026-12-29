/**
 * The people of the 3D world: egg-shaped, painted like wooden toys, with a face, hair and sometimes a bobble hat. They
 * have no legs: they rock. This says who they are and where they stand; crowd.ts draws them.
 */
import * as THREE from 'three/webgpu';
import { pick, rng } from './kit';
import { hasHat, isBald, isShirtless, type Outfit } from './outfits';

/** a grown-up's height (m) */
export const TALL_M = 1.3;

const SKINS = ['#f1c7a5', '#d9a47e', '#a86f4c', '#6b4530'];
const HAIR = ['#2b1d16', '#5a3a22', '#8a5a2c', '#d9ab5a', '#a8452a', '#b9b4ad', '#1c1a22'];
const HATS = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#f6f1e4', '#8a4fb0'];
const HAT_SHARE = 0.3;

export interface Stance {
  /** the way they face: 0 is +z */
  ry: number;
  /** height (m) */
  tall: number;
  /** rocking to the side, and forwards (radians) */
  roll?: number;
  tip?: number;
}

/** the colors a person has, in this order: shirt, skin, hair and hat */
export const COLORS = 4;
/** the red of a hat that isn't there is this much below 0, and as much more as it had */
const NO_HAT = 0.001;

export class Weebles {
  /** nothing in it is drawn; they're out of sight while it, or anything it's in, isn't visible */
  readonly group = new THREE.Group();
  /** how many are there: the first so many */
  count: number;
  /** where each stands, sixteen numbers apiece, and their colors; a hat less than 0 red isn't on their head, but some of what they wear may be in its color */
  readonly at: Float32Array;
  readonly colors: Float32Array;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  /** one for each shirt; place() each of them */
  constructor(
    shirts: THREE.ColorRepresentation[],
    seed: number,
    readonly wears: (Outfit | undefined)[] = [],
  ) {
    const rand = rng(seed);
    const c = new THREE.Color();
    this.count = shirts.length;
    this.at = new Float32Array(shirts.length * 16);
    this.colors = new Float32Array(shirts.length * COLORS * 3);
    shirts.forEach((shirt, i) => {
      const own = wears[i];
      const [skin, hair, hat] = [pick(rand, SKINS), pick(rand, HAIR), pick(rand, HATS)];
      const bare = isShirtless(own);
      [bare ? skin : shirt, skin, isBald(own) ? skin : hair, bare ? shirt : hat].forEach((x, k) => c.set(x).toArray(this.colors, (i * COLORS + k) * 3));
      const red = (i * COLORS + 3) * 3;
      if (rand() >= HAT_SHARE || (own && hasHat(own))) this.colors[red] = -this.colors[red] - NO_HAT;
    });
    this.group.userData.weebles = this;
  }

  /** Stand person `i` with the bottom of the egg at x, y, z. */
  place(i: number, x: number, y: number, z: number, { ry, tall, roll = 0, tip = 0 }: Stance) {
    this.q.setFromEuler(this.e.set(tip, ry, roll, 'YXZ'));
    this.m.compose(this.p.set(x, y, z), this.q, this.s.setScalar(tall)).toArray(this.at, i * 16);
  }

  /** Person `i` isn't there, until placed. */
  leave(i: number) {
    this.at.fill(0, i * 16, i * 16 + 16);
  }

  /** where the bottom of person `i` is */
  feet(i: number, to = new THREE.Vector3()) {
    return to.fromArray(this.at, i * 16 + 12);
  }
}
