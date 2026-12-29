/**
 * The brakes each bike would really have: discs beside the hubs of the modern ones, calipers round the tires of the
 * classic ones, and none on the track bike. Rotors turn with their wheel; the rest stands still on the frame.
 */
import * as THREE from 'three/webgpu';
import type { Gear } from '../game/look';
import type { BikeGeometry } from './bikeGeometry';
import { loft, v, type Batch, type Ring } from './riderParts';

export const BRAKES: Record<Gear['frame'], 'rim' | 'disc' | 'none'> = { road: 'rim', climb: 'disc', aero: 'disc', tt: 'disc', steel: 'rim', cobbles: 'disc', track: 'none' };

// ---- discs, on the left, away from the chain ----

const FRONT_ROTOR_R = 0.08;
/** racers save weight with a smaller one at the back */
export const rotorR = (end: 'front' | 'rear', frame: Gear['frame']) => (end === 'front' || frame === 'cobbles' ? FRONT_ROTOR_R : 0.07);
/** between the spokes and the fork, with a little air on both sides */
const ROTOR_X = 0.0405;
const ROTOR_HALF_M = 0.0011;
/** how far in from its edge the pads reach */
const TRACK_M = 0.015;

/** A brake disc round the wheel's axle: a steel ring with slots, on a black carrier with slanted arms. */
export function rotor(b: Batch, r: number, m: Record<'metal' | 'black', THREE.Material>) {
  const inner = r - TRACK_M;
  const ring = [[inner, -1], [r, -1], [r, 1], [inner, 1]].map(([at, side]) => new THREE.Vector2(at, side * ROTOR_HALF_M));
  b.add(m.metal, new THREE.LatheGeometry(ring, 30).rotateZ(-Math.PI / 2).translate(ROTOR_X, 0, 0));
  const out = (a: number, at: number, x = ROTOR_X) => v(x, Math.cos(a) * at, Math.sin(a) * at);
  const ARMS = 5;
  for (let i = 0; i < ARMS; i++) b.box(m.black, out((i / ARMS) * Math.PI * 2, (inner + 0.02) / 2), 0.0018, inner - 0.008, 0.0065, (i / ARMS) * Math.PI * 2 + 0.4);
  const SLOTS = 12;
  for (let i = 0; i < SLOTS; i++) {
    const a = (i / SLOTS) * Math.PI * 2;
    for (const side of [-1, 1]) b.at(m.black, new THREE.PlaneGeometry(0.003, 0.0078), out(a, r - TRACK_M / 2, ROTOR_X + side * (ROTOR_HALF_M + 0.0004)), a, (side * Math.PI) / 2, side * 0.6);
  }
  b.tube(m.black, v(0.024, 0, 0), v(ROTOR_X + 0.0022, 0, 0), 0.02, { seg: 10 });
}

/**
 * A caliper over the edge of a rotor, lying along the fork leg or stay that runs from the axle past `along`, on its back
 * or upper side. `deep` is how far that side is from the leg's middle.
 */
function discCaliper(b: Batch, axle: THREE.Vector3, along: THREE.Vector3, deep: number, r: number, m: Record<'metal' | 'black', THREE.Material>) {
  const WIDE_M = 0.026;
  const [low, slot, top] = [r - 0.036, r + 0.0025, r + 0.015];
  // seen along the bike: a half on each side of the rotor, joined beyond its edge
  const half = new THREE.Shape(
    [[0.035, low], [0.0382, low], [0.0382, slot], [0.0428, slot], [0.0428, low], [0.053, low], [0.057, low + 0.008], [0.057, top - 0.011], [0.05, top], [0.039, top], [0.035, top - 0.005]].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const up = along.clone().sub(axle).setX(0).normalize();
  const place = new THREE.Matrix4().makeBasis(v(1, 0, 0), up, v(0, -up.z, up.y)).setPosition(v(0, axle.y, axle.z));
  b.add(m.black, new THREE.ExtrudeGeometry(half, { depth: WIDE_M, bevelEnabled: false }).translate(0, 0, -deep - WIDE_M), place);
  // the cap over its piston
  b.add(m.metal, new THREE.CylinderGeometry(0.0075, 0.0085, 0.003, 9).rotateZ(-Math.PI / 2).translate(0.058, (low + top) / 2, -deep - WIDE_M / 2), place);
}

// ---- rim brakes ----

/** where the pads press on the rim, from the axle, and how far off the middle they are: clear of the widest rim */
const PAD_R = 0.305;
const PAD_X = 0.0215;

/**
 * A caliper on a bolt through `mount`, on the side of it that `ahead` points to: two arms round the tire, with a pad at
 * the rim each, and a short one that the cable pulls, on the `pull` side. Gives the point where the cable comes in.
 */
function rimCaliper(b: Batch, axle: THREE.Vector3, mount: THREE.Vector3, ahead: number, pull: number, slim: number, m: Record<'arms' | 'black', THREE.Material>) {
  const spoke = mount.clone().sub(axle).normalize();
  const bolt = v(0, -spoke.z, spoke.y).multiplyScalar(Math.sign(ahead));
  const middle = mount.clone().addScaledVector(bolt, Math.abs(ahead));
  const top = middle.distanceTo(axle);
  // everything lies in the plane through the axle and the middle of the caliper
  const up = middle.clone().sub(axle).normalize();
  const front = v(0, -up.z, up.y).multiplyScalar(Math.sign(ahead));
  const at = (x: number, r: number) => axle.clone().addScaledVector(up, r).setX(x);
  for (const side of [-1, 1]) {
    const path = ([[-0.004, top], [0.021, top - 0.005], [0.0355, top - 0.03], [0.037, 0.335], [0.03, PAD_R]] as const).map(([x, r]) => at(side * x, r));
    const line = new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.5);
    const rings = Array.from({ length: 8 }, (_, i): Ring => {
      const way = line.getTangent(i / 7);
      const wide = (0.0078 - 0.003 * (i / 7)) * slim;
      return { c: line.getPoint(i / 7), a: way.cross(front).multiplyScalar(wide), b: front.clone().multiplyScalar(0.005 * slim) };
    });
    b.add(m.arms, loft(rings, { seg: 6 }));
    b.box(m.black, at(side * PAD_X, PAD_R), 0.008, 0.013, 0.044, Math.atan2(up.z, up.y));
  }
  b.tube(m.arms, mount, middle.clone().addScaledVector(front, 0.01), 0.0065 * slim, { seg: 7 });
  const [end, barrel] = [at(pull * 0.031, top + 0.006), at(pull * 0.032, top + 0.024)];
  b.tube(m.arms, at(0, top), end, 0.0055 * slim, { end: 0.0045 * slim, seg: 6 });
  b.tube(m.arms, at(pull * 0.031, top - 0.002), barrel, 0.0042, { seg: 6 });
  return barrel;
}

/** The part of the brakes that stands still. `blade` is for the deep, flat tubes of aero bikes. */
export function buildBrakes(b: Batch, shape: Gear['frame'], bike: BikeGeometry, blade: boolean, m: Record<'frame' | 'black' | 'metal' | 'chrome', THREE.Material>) {
  const { front, rear, headLow, seat, headAt, headTop } = bike;
  if (BRAKES[shape] === 'disc') {
    discCaliper(b, front, new THREE.CatmullRomCurve3(bike.fork(1), false, 'catmullrom', 0.35).getPoint(0.86), blade ? 0.0165 : 0.0115, rotorR('front', shape), m);
    discCaliper(b, rear, bike.chainstay(1)[0], blade ? 0.0115 : 0.01, rotorR('rear', shape), m);
  }
  if (BRAKES[shape] !== 'rim') return;
  const steel = shape === 'steel';
  const slim = steel ? 0.8 : 1;
  const arms = { arms: steel ? m.chrome : m.metal, black: m.black };
  // the rear one hangs on a bridge between the seat stays, a little over the tire
  const [stay, end] = bike.seatstay(1);
  const share = 1 - 0.392 / rear.distanceTo(stay.clone().setX(0));
  const bridge = stay.clone().lerp(end, share);
  b.tube(m.frame, bridge, bridge.clone().setX(-bridge.x), 0.0065, { seg: 7 });
  const frontEnd = rimCaliper(b, front, headLow.clone().add(v(0, -0.012, 0.004)), 0.027, -1, slim, arms);
  const rearEnd = rimCaliper(b, rear, bridge.clone().setX(0), -0.022, 1, slim, arms);
  const cable = (pts: THREE.Vector3[], steps: number) => b.bend(m.black, pts, 0.0028, steps, 4);
  const seatTop = seat.clone().add(v(0, -0.01, 0));
  if (steel) {
    // from the tops of the levers in a high arch: the left one to the front brake, the right one along the top tube
    cable([v(0.206, 0.942, 0.604), v(0.198, 0.98, 0.622), v(0.165, 1.004, 0.625), v(0.11, 0.998, 0.605), v(0.04, 0.95, 0.562), v(-0.012, 0.87, 0.515), v(-0.03, 0.79, 0.474), frontEnd], 24);
    const tubeTop = headAt(headTop.y - 0.02);
    const on = (t: number) => tubeTop.clone().lerp(seatTop, t).add(v(-0.01, 0.0125, 0));
    cable([v(-0.206, 0.942, 0.604), v(-0.198, 0.98, 0.622), v(-0.165, 1.004, 0.618), v(-0.11, 0.994, 0.575), v(-0.06, 0.955, 0.49), v(-0.034, 0.9, 0.41), on(0.14)], 24);
    b.tube(m.black, on(0.14), on(0.9), 0.0028, { seg: 4 });
    cable([on(0.9), seatTop.clone().add(v(0, 0.035, -0.035)), rearEnd.clone().add(v(-0.002, 0.05, 0.012)), rearEnd], 10);
  } else {
    // out from under the tape, and out of the top tube
    cable([v(-0.05, 0.89, 0.464), v(-0.058, 0.868, 0.505), v(-0.046, 0.8, 0.492), frontEnd], 9);
    cable([seatTop.clone().add(v(0.012, 0.004, 0.08)), seatTop.clone().add(v(0.034, 0.012, 0)), rearEnd.clone().add(v(0.002, 0.045, 0.012)), rearEnd], 9);
  }
}
