/**
 * The rider in their kit, from the neck down to the socks. The body leans from the hips to the shoulders, and arms and legs
 * grow out of it: where they do, their skins and its own are drawn out to one surface (limbs.ts). The legs bend at the hip
 * and the knee, where the skin goes partly with one part and partly with the next (joints.ts).
 */
import * as THREE from 'three/webgpu';
import type { Look } from '../game/look';
import type { BikeGeometry } from './bikeGeometry';
import type { Cloth } from './finishes';
import { jointed, type Goes } from './joints';
import { flowInto, joined, Limb, spaced, steps, tabled, through, type Meeting, type Shape } from './limbs';
import { Batch, facing, loft, v, type LoftOpts, type Ring } from './riderParts';

const { smoothstep, lerp } = THREE.MathUtils;

/** what they wear, and what each part of it is made of */
export interface Kit extends Record<'kit' | 'seam' | 'shorts' | 'skin' | 'black' | 'trim', THREE.Material> {
  look: Look;
  /** down on aero bars */
  tt: boolean;
  cloth: Cloth;
  /** the bands round the legs of their shorts */
  hem: THREE.Material;
  sock: THREE.Material;
  /** round the socks, from under the knee down */
  rings: THREE.Material[];
}

/** One leg as it's built, half of the way round each joint: these points on it, and the numbers of its parts. */
export interface LegAt {
  side: number;
  hip: THREE.Vector3;
  knee: THREE.Vector3;
  ankle: THREE.Vector3;
  parts: Record<'torso' | 'thigh' | 'knee' | 'shin', number>;
}

/** a jersey is this much wider than who wears it, each way (m) */
const CLOTH = 0.005;
/** A speed suit is one piece: its top runs on round the hips, thinner from as far up as this to its hem, where the shorts come out from under it (m). */
const SUIT = { top: 0.3, hem: 0.0005, under: 0.004 };
/** how far up the body the jersey starts, and how much further down at the middle of the back, to the seat */
const HEM = 0.1;
const TAIL = 0.095;
/** what's on it is drawn down with it, from as far up as this */
const TAIL_TOP = 0.36;
/** [how far up the back (0 hips, 1 shoulders), half its width, half its depth, how far the back arches] */
const BODY = [
  [-0.236, 0.012, 0.007, -0.02],
  [-0.229, 0.048, 0.02, -0.016],
  [-0.208, 0.077, 0.037, -0.009],
  [-0.165, 0.102, 0.057, -0.003],
  [-0.095, 0.118, 0.075, 0.002],
  [0, 0.126, 0.089, 0.002],
  [0.12, 0.125, 0.093, 0.008],
  [0.26, 0.118, 0.09, 0.016],
  [0.44, 0.127, 0.092, 0.026],
  [0.62, 0.146, 0.096, 0.03],
  [0.8, 0.158, 0.09, 0.024],
  [0.92, 0.142, 0.076, 0.01],
  [1.01, 0.086, 0.058, 0.002],
  [1.05, 0.05, 0.045, 0],
];
const slice = tabled(BODY);
/** a soft dip down the middle of their seat: how deep it is, and how far to the sides it reaches (m) */
const DIP = { deep: 0.004, wide: 0.03 };

/** the gap where an arm meets the body is filled as far as they're about this near each other, and where a leg does (m) */
const ARMPIT_M = 0.06;
const COLLAR_M = 0.045;
const GROIN_M = 0.06;
/** half as wide as a collar is (m) */
const COLLAR_R = 0.08;
/** how thick an arm is in its sleeve, from the body to the elbow */
const SLEEVE = tabled([[0, 0.054], [0.12, 0.0555], [0.35, 0.053], [0.7, 0.047], [1, 0.044]]);
/** a leg, from the seat to the knee: [how far along, how thick, how far it bulges to the back] */
const SHORTS = tabled([[0, 0.058, 0.026], [0.1, 0.066, 0.021], [0.24, 0.073, 0.014], [0.38, 0.0745, 0.008], [0.52, 0.07, 0.005], [0.74, 0.06, 0.001], [1, 0.05, 0]]);

/** the skin of an arm in between sleeve and glove: [how far along, how thick, how far it bulges to the back] */
const ARM = through([[0.66, 0.041, 0], [0.88, 0.038, 0], [1, 0.0375, 0.003], [1.12, 0.039, 0.001], [1.25, 0.04, 0], [1.6, 0.032, 0], [1.9, 0.025, 0]]);
/** and that of a leg down to the shoe */
const LEG = through([[0.7, 0.0565, 0], [0.9, 0.0505, -0.002], [1, 0.0505, -0.007], [1.08, 0.049, -0.001], [1.2, 0.053, 0.011], [1.34, 0.053, 0.016], [1.52, 0.043, 0.01], [1.74, 0.032, 0.002]]);

/** how steeply the body rises from the saddle (radians), and how far up the back it bends to where the shoulders are */
const RISE = Math.atan2(0.35, 0.4);
const BENDS = [-0.05, 0.3];

/**
 * The line that the body is built round, from the hips (0) to the shoulders (1). Whatever the bike they sit on it alike: if
 * the shoulders are further down, it's the lower back that bends.
 */
export class Spine {
  len = 1;
  /** for the last place it was asked about: how far up it is, and how far behind (m) */
  t = 0;
  behind = 0;
  /** it turns by so much on the way, along a circle of this radius (m) */
  private turn = 1e-6;
  private radius = 1;
  /** which way it goes up to there: its angle's sine and cosine, and those further up */
  private low: [sin: number, cos: number];
  private high: [sin: number, cos: number] = [0, 1];
  /** where it starts to turn, and where it has turned */
  private start = new THREE.Vector3();
  private end = new THREE.Vector3();
  private rise: number;
  private last = v(0, NaN, 0);

  constructor(hips: THREE.Vector3, shoulder: THREE.Vector3) {
    const to = new THREE.Vector3().subVectors(shoulder, hips);
    const lean = Math.atan2(to.y, to.z);
    this.rise = Math.max(RISE, lean);
    this.low = [Math.sin(this.rise), Math.cos(this.rise)];
    const from = new THREE.Vector3();
    // so much that it comes out at the shoulders
    for (let i = 0; i < 8; i++) {
      this.radius = ((BENDS[1] - BENDS[0]) * this.len) / this.turn;
      const at = this.at(1).sub(from.copy(this.at(0)));
      this.turn = Math.max(1e-6, this.turn + Math.atan2(at.y, at.z) - lean);
      this.len *= to.length() / at.length();
    }
    this.start.subVectors(hips, from);
    const high = this.rise - this.turn;
    this.high = [Math.sin(high), Math.cos(high)];
    this.end = this.at(BENDS[1]);
  }

  /** A place on it, or `behind` m from it. */
  at(t: number, behind = 0) {
    const k = THREE.MathUtils.clamp(t, BENDS[0], BENDS[1]);
    const angle = this.rise - (this.turn * (k - BENDS[0])) / (BENDS[1] - BENDS[0]);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const [r, on] = [this.radius, (t - k) * this.len];
    return v(0, cos * (r + behind) - this.low[1] * r + sin * on, this.low[0] * r - sin * (r + behind) + cos * on).add(this.start);
  }

  /** Find how far up it a place is, and how far behind. */
  find(p: THREE.Vector3) {
    // it's asked about the same place several times in a row
    if (p.y === this.last.y && p.z === this.last.z) return this;
    this.last.copy(p);
    const { start, end, low, high, radius } = this;
    let [y, z] = [p.y - end.y, p.z - end.z];
    const over = y * high[0] + z * high[1];
    if (over >= 0) {
      this.t = BENDS[1] + over / this.len;
      this.behind = y * high[1] - z * high[0];
      return this;
    }
    [y, z] = [p.y - start.y, p.z - start.z];
    const on = y * low[0] + z * low[1];
    if (on <= 0) {
      this.t = BENDS[0] + on / this.len;
      this.behind = y * low[1] - z * low[0];
    } else {
      y += low[1] * radius;
      z -= low[0] * radius;
      this.t = BENDS[0] + ((this.rise - Math.atan2(-z, y)) * radius) / this.len;
      this.behind = Math.sqrt(y * y + z * z) - radius;
    }
    return this;
  }
}

/** Skins by what they are: they take a while, and are the same for all who ride such a bike, whatever their colors. */
const made = new Map<string, THREE.BufferGeometry>();

export function buildBody({ hips, shoulder, bars }: BikeGeometry, legs: LegAt[], m: Kit, torso: THREE.Object3D, still: THREE.Object3D) {
  const { look, tt } = m;
  const { design } = look;
  const suit = design === 'suit';
  const once = (what: string, make: () => THREE.BufferGeometry) => {
    const name = `${look.frame} ${what}`;
    const skin = made.get(name) ?? make();
    made.set(name, skin);
    return skin;
  };
  const spine = new Spine(hips, shoulder);
  const { len } = spine;
  const height = (p: THREE.Vector3) => spine.find(p).t;
  /** round the body at a height, `out` m from it */
  const ring = (t: number, out = 0): Ring => {
    const arch = slice(t, 3);
    const c = spine.at(t, arch);
    return { c, a: v(slice(t, 1) + out, 0, 0), b: spine.at(t, arch + slice(t, 2) + out).sub(c) };
  };
  const body: Shape = (p) => {
    const { t, behind } = spine.find(p);
    const [w, d] = [slice(t, 1), slice(t, 2)];
    const [x, y] = [p.x / w, (behind - slice(t, 3)) / d];
    const r = Math.sqrt(x * x + y * y);
    return Math.max(r < 0.01 ? -d : ((r - 1) * r) / Math.sqrt((x / w) ** 2 + (y / d) ** 2), (BODY[0][0] - t) * len);
  };
  /** the body with the dip in it, from below the tailbone on */
  const seated: Shape = (p) => {
    const { t, behind } = spine.find(p);
    return body(p) + DIP.deep * Math.exp(-((p.x / DIP.wide) ** 2)) * smoothstep(behind, -0.03, 0.03) * (1 - smoothstep(t, -0.12, 0.03));
  };

  // the arms: on a road bike a relaxed bend at the elbow, with the hands on the hoods, else forearms on the pads
  const arms = [-1, 1].map((side) => {
    const limb = new Limb(
      shoulder.clone().add(tt ? v(side * 0.146, -0.044, -0.026) : v(side * 0.15, -0.052, -0.018)),
      (tt ? v(side * 0.105, 0.923, 0.475) : v(side * 0.2, 1.085, 0.305)).add(bars),
      (tt ? v(side * 0.056, 0.913, 0.75) : v(side * 0.206, 0.957, 0.535)).add(bars),
      0.05,
    );
    return { side, limb, shape: limb.upper((s) => SLEEVE(s, 1)) };
  });
  const sleeves: Shape = (p) => arms[p.x < 0 ? 0 : 1].shape(p);
  const lower = legs.map((l) => new Leg(l, seated));
  const near = (p: THREE.Vector3) => lower[p.x < 0 ? 0 : 1];
  /** 0 in front, where the legs fold up against the belly, and 1 from the hips round to the back */
  const round = (p: THREE.Vector3) => smoothstep(spine.find(p).behind, -0.06, 0);
  // not up at the hem of a jersey, nor on the belly
  const groin: Shape = (p) => GROIN_M * (1 - smoothstep(height(p), -0.02, lerp(0.7 * HEM, SUIT.top, suit ? round(p) : 0)));
  const seat: Meeting = { own: seated, other: (p) => near(p).shape(p), fill: groin, most: GROIN_M };
  /** how much of the tail there is on that side of the body: it starts a little in front of the hips, and is 1 at the middle of the back */
  const tail = (p: THREE.Vector3) => {
    const { t, behind } = spine.find(p);
    return THREE.MathUtils.clamp(((behind - slice(t, 3)) / slice(t, 2) + 0.3) / 1.3, 0, 1) ** 1.5;
  };
  const hem = (p: THREE.Vector3) => HEM - TAIL * tail(p);
  const whole = joined(seat);
  const jersey: Shape = (p) =>
    suit && height(p) < SUIT.top ? lerp(body(p), whole(p), round(p)) - lerp(SUIT.hem, CLOTH, smoothstep(height(p), hem(p), SUIT.top)) : body(p) - CLOTH;
  const collar = spine.at(1.01);
  // less so by the collar
  const armpit: Shape = (p) => {
    const off = (height(p) - 1.01) * len;
    const out = Math.sqrt(Math.max(0, p.distanceToSquared(collar) - off * off)) - COLLAR_R;
    return lerp(COLLAR_M, ARMPIT_M, smoothstep(Math.sqrt(Math.max(0, out) ** 2 + off * off), 0, 0.06));
  };
  /** A skin round the body, with the small of its back drawn down to the jersey's tail. What's below the hem goes with it, down to `end`. */
  const tailed = (rings: Ring[], opts: LoftOpts & { seg: number }, end = -1) => {
    const g = loft(rings, opts);
    const [at, p] = [g.getAttribute('position'), new THREE.Vector3()];
    for (let i = 0; i < at.count; i++) {
      const { t, behind } = spine.find(p.fromBufferAttribute(at, i));
      if (t >= TAIL_TOP || t <= end) continue;
      const down = Math.min((t - end) / (HEM - end), 1 - smoothstep(t, HEM, TAIL_TOP));
      const { y, z } = spine.at(t - TAIL * tail(p) * down, behind);
      at.setXYZ(i, p.x, y, z);
    }
    return facing(g, opts.seg + 1);
  };
  /** what lies on the body, `out` m from it, flows into the arms */
  const flows = (rings: Ring[], opts: LoftOpts & { seg: number }, out: number, lies?: Parameters<typeof flowInto>[3]) =>
    flowInto(tailed(rings, opts), { own: jersey, other: sleeves, fill: armpit, most: ARMPIT_M }, out - CLOTH, lies);
  /** a band or panel lying on the body between two heights */
  const over = (t0: number, t1: number, out: number, arc?: [number, number], seg = 20) =>
    once(`over ${[t0, t1, out, arc, seg]}`, () => flows(steps(t0, t1, Math.max(2, Math.round((t1 - t0) / 0.04))).map((t) => ring(t, out)), { arc, seg }, out));

  const b = new Batch();
  // the pictures on it are spaced by these heights, and near the arms it has more rings
  const marks = [HEM, ...BODY.map((r) => r[0]).filter((t) => t > HEM)];
  const heights = [HEM, 0.12, 0.16, 0.2, 0.25, 0.3, 0.36, 0.43, ...steps(0.5, 1.03, 16)];
  b.add(m.cloth.torso, once(`torso ${m.cloth.repeat} ${suit}`, () => flows(heights.map((t) => ({ ...ring(t, CLOTH), along: spaced(marks, t) })), { seg: 44, repeat: m.cloth.repeat }, CLOTH)));
  if (!suit) b.add(m.seam, over(HEM - 0.01, HEM + 0.025, 0.009, undefined, 44));
  // three pockets across the small of the back (only their tops on a patterned cloth, which runs on over them), a darker panel down each side
  const patterned = !['plain', 'band', 'polka', 'stars', 'wool'].includes(design);
  const [l, r] = [Math.PI * 0.23, Math.PI * 0.77];
  if (!patterned) b.add(m.seam, over(0.13, 0.33, 0.011, [l, r], 8));
  if (!suit) b.add(m.trim, over(0.32, 0.342, 0.013, [l, r], 8));
  if (!suit) for (const at of [0.41, 0.59]) b.add(m.shorts, over(0.13, 0.325, 0.013, [Math.PI * at - 0.02, Math.PI * at + 0.02], 1));
  if (design === 'band') {
    for (const c of [0, Math.PI]) b.add(m.seam, once(`side ${c}`, () => flows([...steps(0.13, 0.37, 6), 0.45, 0.54, ...steps(0.62, 0.78, 4)].map((t) => ring(t, 0.008)), { arc: [c - 0.3, c + 0.3], seg: 6 }, 0.008)));
    b.add(m.trim, over(0.56, 0.64, 0.011));
    b.add(m.seam, over(0.66, 0.69, 0.011));
  }
  b.add(m.trim, once('collar', () => flows([0.995, 1.017, 1.04].map((t) => ring(t, 0.01)), { seg: 44 }, 0.01, 'over both')));
  b.limb(m.skin, spine.at(1 - 0.02 / len), shoulder.clone().add(v(0, 0.125, 0.085)), [[0, 0.056], [0.4, 0.048], [1, 0.047]], 18);

  for (const { side, limb, shape } of arms) {
    const thick = (s: number, more = 0) => [s, SLEEVE(s, 1) + more] as const;
    const down = [0, 0.05, 0.1, 0.16, 0.22, 0.28, 0.35, 0.46, 0.58, 0.7].map((s) => thick(s));
    const flows = (g: THREE.BufferGeometry, out = 0) => flowInto(g, { own: shape, other: jersey, fill: armpit, most: ARMPIT_M }, out, 'on top');
    const skin = (mat: THREE.Material, what: string, make: () => THREE.BufferGeometry) => b.add(mat, once(`${what} ${side}`, make));
    const { sleeves, sleeveRepeat: repeat } = m.cloth;
    skin(sleeves[side > 0 ? 0 : 1], `sleeve ${repeat}`, () => flows(limb.skin([...limb.cap(SLEEVE(0, 1)), ...down], { seg: 22, repeat }, [-0.17, -0.1, 0.06, 0.35, 0.7])));
    skin(m.trim, 'cuff', () => limb.skin([0.62, 0.71].map((s) => thick(s, 0.0025)), { seg: 18 }));
    if (look.sleeves === 'ranks') for (const s of [0.2, 0.32, 0.44]) skin(m.trim, `rank ${s}`, () => flows(limb.skin([s, s + 0.055].map((at) => thick(at, 0.0025)), { seg: 22 }), 0.0025));
    // a speed suit's sleeves run down to the gloves
    skin(suit ? m.kit : look.sleeves === 'warmers' ? m.trim : m.skin, 'arm', () => limb.skin([...steps(0.66, 0.84, 2), ...steps(0.88, 1.16, 7), ...steps(1.25, 1.9, 5)].map((s) => [s, ARM(s, 1), ARM(s, 2)] as const), { seg: 12 }));
    // gloves, with the fingers curled round the hood or the extension
    skin(m.black, 'glove', () => limb.skin([[1.8, 0.028], [1.88, 0.029], [1.96, 0.034], [2.12, 0.036], [2.2, 0.024]], { seg: 12 }));
    const grip = (tt ? v(side * 0.054, 0.893, 0.785) : v(side * 0.206, 0.925, 0.575)).add(bars);
    for (let i = 0; i < 4; i++) {
      const f = tt ? v(0, 0.012 - i * 0.014, 0.004 * i) : v(0, 0.012 - i * 0.011, 0.008 - i * 0.017);
      b.box(i < 3 ? m.black : m.skin, grip.clone().add(f), 0.054, 0.013, 0.036, tt ? 0 : 0.5);
    }
    b.tube(m.skin, limb.c.clone().add(v(-side * 0.026, 0, 0)), grip.clone().add(v(-side * 0.028, 0.008, 0.01)), 0.01, { seg: 6 });
  }
  b.build(torso);

  const below = [-0.236, -0.229, -0.208, -0.18, -0.14, -0.095, -0.045, 0, 0.04];
  const shorts = () => {
    if (!suit) return flowInto(loft([...below, 0.08, 0.12, 0.17].map((t) => ring(t)), { seg: 48 }), seat);
    // right to the hem of their top, and then under it; by the hem in front they're on the body, not on the thigh
    const own: Shape = (p) => seated(p) + SUIT.under * smoothstep(height(p), hem(p), hem(p) + 0.04);
    const other: Shape = (p) => near(p).shape(p) + GROIN_M * (1 - round(p)) * smoothstep(height(p), hem(p) - 0.04, hem(p) - 0.01);
    return flowInto(tailed([...below, 0.075, HEM, 0.13, 0.17].map((t) => ring(t)), { seg: 44 }, below[2]), { ...seat, own, other });
  };
  // what's under the jersey stays with it
  const free: Shape = (p) => 1 - smoothstep(height(p), hem(p) - 0.12, hem(p) - 0.02);
  b.add(m.shorts, once(`seat ${suit}`, () => jointed(shorts(), (p) => near(p).goes(p, free(p)))));
  for (const leg of lower) {
    const skin = (mat: THREE.Material, rings: Parameters<Limb['skin']>[0], seg: number, onto = (g: THREE.BufferGeometry) => g) =>
      b.add(mat, once(`leg ${leg.limb.a.x} ${rings[0]} ${suit}`, () => jointed(onto(leg.limb.skin(rings, { seg })), (p) => leg.goes(p, lerp(1, free(p), round(p))))));
    const thick = (s: number, more = 0) => [s, SHORTS(s, 1) + more, SHORTS(s, 2)] as const;
    // bib shorts to above the knee, with a gripper at the hem
    skin(m.shorts, [...leg.limb.cap(SHORTS(0, 1), SHORTS(0, 2)), ...[0, 0.05, 0.1, 0.15, 0.2, 0.28, 0.38, 0.5, 0.61, 0.69, 0.73].map((s) => thick(s))], 20, (g) => flowInto(g, { own: leg.shape, other: seated, fill: groin, most: GROIN_M }, 0, 'on top'));
    skin(m.hem, [0.69, 0.74].map((s) => thick(s, 0.004)), 20);
    skin(m.skin, [...steps(0.7, 0.82, 2), ...steps(0.86, 1.14, 8), ...steps(1.2, 1.74, 6)].map((s) => [s, LEG(s, 1), LEG(s, 2)] as const), 14);
    skin(m.sock, [[1.66, 0.0375, 0.004], [1.8, 0.034, 0.001], [2, 0.034]], 14);
    m.rings.forEach((mat, i) => skin(mat, [[1.69 + i * 0.06, 0.0385 - i * 0.0009, 0.004 - i * 0.0008], [1.725 + i * 0.06, 0.0377 - i * 0.0009, 0.003 - i * 0.0006]], 14));
  }
  b.build(still);
}

/** the skin round a knee goes partly with it as far as this to either side (m) */
const KNEE_M = 0.065;
/** between their legs it stays with the body */
const MIDDLE_M = 0.05;

class Leg {
  readonly limb: Limb;
  readonly shape: Shape;
  private down: THREE.Vector3;
  /** across the knee */
  private past: THREE.Vector3;

  constructor(
    private at: LegAt,
    private body: Shape,
  ) {
    const { hip, knee, ankle } = at;
    this.limb = new Limb(hip, knee, ankle, 0.07);
    this.shape = this.limb.upper((s) => SHORTS(s, 1), (s) => SHORTS(s, 2));
    this.down = new THREE.Vector3().subVectors(knee, hip).normalize();
    this.past = new THREE.Vector3().subVectors(ankle, knee).normalize().add(this.down).normalize();
  }

  /** Which parts a spot on the leg goes with, or one on the shorts by it: with the thigh by no more than `free`. */
  goes(p: THREE.Vector3, free: number): Goes {
    const { hip, knee, parts } = this.at;
    const s = q.subVectors(p, hip).dot(this.down) / hip.distanceTo(knee);
    if (s > 0.5) {
      const past = q.subVectors(p, knee).dot(this.past);
      return [parts.knee, past < 0 ? parts.thigh : parts.shin, smoothstep(Math.abs(past), 0, KNEE_M)];
    }
    const inTheMiddle = lerp(1 - smoothstep(Math.abs(p.x), 0, MIDDLE_M), 0, smoothstep(s, 0.05, 0.4));
    return [parts.torso, parts.thigh, smoothstep(this.body(p) - this.shape(p), -GROIN_M, 0) * (1 - inTheMiddle) * free];
  }
}
const q = new THREE.Vector3();
