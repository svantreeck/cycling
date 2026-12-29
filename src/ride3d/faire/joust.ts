/** Two knights who ride at each other along the barrier (tilt.ts), so that they meet as the rider comes by: their lances break, and they come back on its other side. */
import * as THREE from 'three/webgpu';
import { CONE8, Kit, rng, SLAB, type Col } from '../kit';
import { moves } from '../scenery';
import { TALL_M, Weebles } from '../weeble';
import { PAINTS } from './heraldry';
import { charger, leg, LEGS, SADDLE_M, type Trappings } from './horse';
import type { Faire } from './land';
import { goneAt, itsTime, MEET_S, RIDE_S, wayAt, type Fix } from './tilt';

const KNIGHTS: Trappings[] = [
  { coat: '#d8d2c6', a: PAINTS.red, b: PAINTS.white, trim: PAINTS.gold },
  { coat: '#4a3528', a: PAINTS.blue, b: PAINTS.gold, trim: PAINTS.white },
];

/** how far a horse gets with each bound, standing still and for each m/s (m), and how far its legs swing then (rad) */
const [STRIDE_M, STRIDE_MS] = [1.7, 0.33];
const [STEPS, BOUNDS] = [0.2, 0.62];
/** when each leg comes forward, as a share of a bound: at a walk, and at a gallop. In front left and right, then behind */
const WALK = [0.25, 0.75, 0, 0.5];
const GALLOP = [0.5, 0.62, 0, 0.12];
/** they've broken into a gallop between these (m/s) */
const GALLOPS = [2.6, 5.5];

/** a lance is held here by its rider's side, comes down over so much of the way before they meet, and points this far to the left (m, s, rad) */
const HAND = new THREE.Vector3(-0.5, SADDLE_M + 0.55, 0.14);
const LOWERS_S = [MEET_S - 2.6, MEET_S - 0.9];
const [UPRIGHT, LEVEL, ACROSS] = [-1.28, 0.03, 0.4];
/** what's left of it once it's broken, and how long its splinters fly (s) */
const BROKEN = 0.42;
const FLIES_S = 1.5;
const SPLINTERS = 16;

const step = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** A lance, its grip at the origin and its point to +z, in two colors by turns. */
export function lance(k: Kit, a: Col, b: Col) {
  const [from, to, n] = [-0.95, 3.1, 11];
  const thick = (z: number) => (z < 0.2 ? 0.08 : 0.08 - ((z - 0.2) / (to - 0.2)) * 0.046);
  for (let i = 0; i < n; i++) {
    const [z0, z1] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
    k.add(new THREE.CylinderGeometry(thick(z1), thick(z0), z1 - z0, 7).rotateX(Math.PI / 2), i % 2 ? b : a, { z: (z0 + z1) / 2 });
  }
  // what keeps the hand safe, and the blunt end
  k.add(new THREE.CylinderGeometry(0.06, 0.21, 0.3, 10).rotateX(Math.PI / 2), PAINTS.gold, { z: 0.34 });
  for (let i = 0; i < 3; i++) k.add(CONE8, PAINTS.gold, { x: Math.cos(i * 2.1) * 0.035, y: Math.sin(i * 2.1) * 0.035, z: to, rx: Math.PI / 2, sx: 0.05, sy: 0.12, sz: 0.05 });
}

interface Knight {
  horse: THREE.Group;
  lance: THREE.Object3D;
  fix: Fix;
  /** how far into a bound it is (0…1) */
  bound: number;
}

export class Joust {
  readonly group = new THREE.Group();
  private knights: Knight[];
  private riders = new Weebles(KNIGHTS.map(({ a }) => a), 91, ['jouster', 'jouster']);
  private legs: THREE.InstancedMesh;
  private splinters: THREE.InstancedMesh;
  /** which way each of those goes, and how fast it turns (m/s, rad/s) */
  private flung: Float32Array;
  /** how long they've been under way, or have rested since (s), and whether the first of them is on the far side */
  private t = RIDE_S;
  private rests = 99;
  private back = true;
  private spot = { x: 0, z: 0 };
  private along: number;
  private m = new THREE.Matrix4();
  private q = new THREE.Matrix4();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private stance = { ry: 0, tall: TALL_M * 1.26, roll: 0, tip: 0 };

  constructor(
    private faire: Faire,
    paint: THREE.Material,
    shaded: boolean,
    /** height of the ground as drawn */
    private ground: (x: number, z: number) => number,
  ) {
    this.along = Math.atan2(faire.dx, faire.dz);
    this.knights = KNIGHTS.map((colors) => {
      const [body, arm] = [new Kit(), new Kit()];
      charger(body, colors);
      shield(body, colors);
      arm.push(0, 0, 0, 0, 0, 1.22);
      lance(arm, colors.a, colors.b);
      arm.pop();
      const horse = new THREE.Group();
      horse.rotation.order = 'YXZ';
      const held = arm.build(paint)!;
      held.position.copy(HAND);
      held.rotation.order = 'YXZ';
      horse.add(body.build(paint)!, held);
      return { horse, lance: held, fix: { a: 0, l: 0, way: 0 }, bound: 0 };
    });
    // all but the hooves are under the cloth, so that the same legs do in front and behind
    const [legs, chip] = [new Kit(), new Kit()];
    leg(legs, '#8a7460');
    chip.add(SLAB, '#e6c89a', { sx: 0.07, sy: 0.05, sz: 0.42 });
    this.legs = new THREE.InstancedMesh(legs.build(paint)!.geometry, paint, KNIGHTS.length * LEGS.length);
    this.splinters = new THREE.InstancedMesh(chip.build(paint)!.geometry, paint, SPLINTERS);
    this.legs.frustumCulled = this.splinters.frustumCulled = false;
    this.splinters.visible = false;
    const rand = rng(77);
    this.flung = Float32Array.from({ length: SPLINTERS * 4 }, (_, i) => (i % 4 === 1 ? 2 + rand() * 3.6 : i % 4 === 3 ? 6 + rand() * 9 : (rand() - 0.5) * 6));
    this.group.add(...this.knights.map((k) => k.horse), this.legs, this.splinters, this.riders.group);
    this.group.traverse((x) => {
      if (!(x as THREE.Mesh).isMesh) return;
      x.castShadow = x.receiveShadow = shaded;
      moves(x);
    });
    this.move(0);
  }

  /** The rider is at `a`, going at `v` m/s. */
  update(dt: number, a: number, v: number) {
    if (this.t < RIDE_S) this.t += dt;
    else {
      this.rests += dt;
      if (itsTime(this.rests, a, v)) {
        [this.t, this.rests] = [0, 0];
        this.back = !this.back;
      }
    }
    this.move(dt);
  }

  private move(dt: number) {
    const { faire, t, spot, m, e, p, stance } = this;
    const s = goneAt(t);
    const v = t < RIDE_S ? (goneAt(t + 0.05) - goneAt(t - 0.05)) / 0.1 : 0;
    const gallops = step((v - GALLOPS[0]) / (GALLOPS[1] - GALLOPS[0]));
    const swing = v < 0.05 ? 0 : STEPS + (BOUNDS - STEPS) * Math.min(1, v / 9);
    const since = t - MEET_S;
    // knocked back as they meet
    const hit = since > 0 && since < 2.2 ? Math.exp(-since * 2.4) * Math.cos(since * 5) : 0;
    const level = step((t - LOWERS_S[0]) / (LOWERS_S[1] - LOWERS_S[0])) * (1 - step((since - 0.25) / 1.4));
    for (let i = 0; i < 2; i++) {
      const k = this.knights[i];
      const { fix, horse, lance } = k;
      wayAt(s, this.back !== (i === 1), fix);
      k.bound = (k.bound + (v * dt) / (STRIDE_M + STRIDE_MS * v)) % 1;
      const turn = k.bound * Math.PI * 2;
      const up = gallops * 0.1 * (1 + Math.sin(turn)) + (1 - gallops) * swing * 0.06 * (1 + Math.sin(turn * 2));
      faire.into(spot, fix.a, fix.l);
      const way = this.along + fix.way;
      const nose = gallops * 0.075 * Math.sin(turn + 1.1);
      horse.position.set(spot.x, this.ground(spot.x, spot.z) + up, spot.z);
      horse.rotation.set(nose, way, 0);
      horse.updateMatrix();
      // each goes back and forth from where it's fixed
      for (let j = 0; j < 4; j++) {
        const at = WALK[j] + (GALLOP[j] - WALK[j]) * gallops;
        m.makeRotationFromEuler(e.set(-Math.sin((k.bound + at) * Math.PI * 2) * swing, 0, 0)).setPosition(LEGS[j]);
        this.legs.setMatrixAt(i * 4 + j, m.premultiply(horse.matrix));
      }
      p.set(0, SADDLE_M, -0.1).applyMatrix4(horse.matrix);
      stance.ry = way;
      stance.tip = nose * 0.4 + gallops * 0.12 * (1 - Math.min(1, Math.abs(hit) * 2)) - hit * 0.5;
      this.riders.place(i, p.x, p.y, p.z, stance);
      // it's whole again once they've turned round
      lance.scale.z = since > 0 && t < RIDE_S - 0.6 ? BROKEN : 1;
      lance.rotation.set(UPRIGHT + (LEVEL - UPRIGHT) * level - hit * 0.25, ACROSS * level, 0);
    }
    this.legs.instanceMatrix.needsUpdate = true;
    this.fling(since);
  }

  /** What's left of their lances, so long after they broke. */
  private fling(since: number) {
    const { splinters, flung, faire, knights, spot, m, q, p, e } = this;
    splinters.visible = since > 0 && since < FLIES_S;
    if (!splinters.visible) return;
    const a = (knights[0].fix.a + knights[1].fix.a) / 2;
    const l = (knights[0].fix.l + knights[1].fix.l) / 2;
    faire.into(spot, a, l);
    const ground = this.ground(spot.x, spot.z) + 0.05;
    const from = ground + SADDLE_M + 0.7;
    for (let i = 0; i < SPLINTERS; i++) {
      const vx = flung[i * 4];
      const vy = flung[i * 4 + 1];
      const vz = flung[i * 4 + 2];
      const spin = flung[i * 4 + 3];
      const y = from + vy * since - 4.9 * since * since;
      const lies = y < ground;
      // it lies where it fell
      const t = lies ? (vy + Math.sqrt(vy * vy + 19.6 * (from - ground))) / 9.8 : since;
      m.makeRotationFromEuler(e.set(lies ? 0 : spin * t, spin * t * 0.7, 0));
      q.makeTranslation(p.set(spot.x + vx * t, Math.max(ground, y), spot.z + vz * t));
      splinters.setMatrixAt(i, q.multiply(m));
    }
    splinters.instanceMatrix.needsUpdate = true;
  }
}

/** The shield on a knight's left arm, in halves of their two colors. */
function shield(k: Kit, { a, b, trim }: Trappings) {
  k.push(0.52, SADDLE_M + 0.74, 0.24, Math.PI / 2 - 0.55, 0.08, 1.18);
  const half = (e: number, s: number, z: number) => {
    const shape = new THREE.Shape([[0, 0.42], [0.31, 0.42], [0.31, 0.05], [0.2, -0.24], [0, -0.46]].map(([x, y]) => new THREE.Vector2(x * e * s, y * s)));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).translate(0, 0, z);
  };
  for (const e of [-1, 1]) {
    k.add(half(e, 1.12, -0.02), trim);
    k.add(half(e, 1, 0.02), e < 0 ? a : b);
  }
  k.pop();
}
