/** The balloons of the festival, and who's in their baskets. */
import * as THREE from 'three/webgpu';
import { Kit } from '../kit';
import { asLight } from '../lights';
import { moves } from '../scenery';
import type { StageBase, Stage } from '../stage';
import { Weebles, TALL_M } from '../weeble';
import { DOWNWIND, gustOn } from '../wind';
import { LINE as ROPE } from '../camp';
import { BASKET, basket, cloths, envelope, flames, ropes, type Pattern } from './envelope';
import { blown, burning, climbed, COMES_BACK_M, SETS_OUT_M, tetheredUp } from './flight';
import { MOUTH, stakes } from './grounds';
import { ALOFT, FILLING, LAUNCH, STANDING, TETHERED, type Fiesta } from './land';

/** nothing moves with the rider further off than this (m) */
const MOVES_M = 1500;
/** how much the light shines through their cloth, and how much more while the burner's lit: by day, and after dark */
const GLOW = { day: [0.16, 0.06], dusk: [0.14, 0.22] };
/** and how bright the flame is itself (lights.ts) */
const FLAME = 1.35;
/** the light of a flame, through the cloth */
const WARM = '#ffd3a0';
/** the wind tips them over by so much, and by so much more in a gust (rad); those on their way hardly feel it */
const LEANS = [0.012, 0.05];
/** those on their way wander about this far (m) */
const WANDERS_M = 14;
/** ropes of each that's held by some */
const HELD = 3;

interface Balloon {
  how: 'stands' | 'tethered' | 'launch' | 'aloft';
  pattern: Pattern;
  /** where its basket stands, or where it is over */
  x: number;
  y: number;
  z: number;
  phase: number;
  /** how many are in it */
  crew: number;
  cloth: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
}

export class Fleet {
  private balloons: Balloon[];
  private filling: THREE.Mesh;
  private baskets: THREE.InstancedMesh;
  private fires: THREE.InstancedMesh;
  private held: THREE.InstancedMesh;
  private stakes: THREE.Vector3[];
  private crews: Weebles;
  private middle: { x: number; z: number };
  /** the one that takes off: how high it is, and whether it's on its way up */
  private up = 0;
  private goes = false;
  private base = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private turn = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private tips = new THREE.Vector3(DOWNWIND[1], 0, -DOWNWIND[0]).normalize();

  constructor(
    private stage: Stage<StageBase>,
    fiesta: Fiesta,
  ) {
    const { ground, dusk } = stage.o;
    const map = cloths();
    stage.keep(map);
    const paint = () => new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: WARM, emissiveIntensity: GLOW[dusk ? 'dusk' : 'day'][0], flatShading: true });
    const cloth = (pattern: Pattern, mat: THREE.Material) => {
      const mesh = moves(new THREE.Mesh(envelope(pattern), mat));
      mesh.matrixAutoUpdate = false;
      stage.put(mesh);
      return mesh;
    };
    const on = (how: Balloon['how'], a: number, l: number, pattern: Pattern, i: number, crew: number, up?: number): Balloon => {
      const { x, z } = fiesta.at(a, l);
      const mat = paint();
      return { how, pattern, x, y: up === undefined ? ground(x, z) : fiesta.levelAt() + up, z, phase: i * 17.3, crew, mat, cloth: cloth(pattern, mat) };
    };
    const looks: Pattern[] = ['dots', 'rainbow', 'bike', 'spiral', 'daisies', 'zigzag', 'checks', 'night', 'rainbow', 'bike'];
    this.balloons = [
      ...STANDING.map((s) => ({ how: 'stands' as const, ...s })),
      ...TETHERED.map((s) => ({ how: 'tethered' as const, ...s })),
      { how: 'launch' as const, ...LAUNCH },
      ...ALOFT.map((s) => ({ how: 'aloft' as const, ...s })),
    ].map((s, i) => on(s.how, s.a, s.l, looks[i], i, s.how === 'stands' ? 1 : 2, 'up' in s ? s.up : undefined));
    this.middle = fiesta.at(75, 60);
    this.filling = cloth('checks', paint());
    this.lay(fiesta);

    const n = this.balloons.length;
    const [k, fire, rope] = [new Kit(), new Kit(), new Kit()];
    basket(k);
    ropes(k);
    flames(fire);
    rope.add(ROPE, '#e9dfc4');
    const many = (kit: Kit, mat: THREE.Material, count: number, r: number, casts = true) => {
      const mesh = moves(new THREE.InstancedMesh(kit.build(mat)!.geometry, mat, count));
      // wherever they go
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(this.middle.x, fiesta.levelAt() + r / 3, this.middle.z), r);
      stage.put(mesh, { casts });
      return mesh;
    };
    this.baskets = many(k, stage.closed, n, 420);
    this.fires = many(fire, asLight(new THREE.MeshBasicMaterial({ vertexColors: true }), FLAME), n, 420, false);
    this.fires.receiveShadow = false;
    this.held = many(rope, stage.closed, TETHERED.length * HELD, 60, false);
    this.stakes = TETHERED.flatMap(({ a, l }) =>
      stakes(a, l).map((s) => {
        const { x, z } = fiesta.at(s.a, s.l);
        return new THREE.Vector3(x, ground(x, z) + 0.3, z);
      }),
    );
    const all = this.balloons.reduce((sum, b) => sum + b.crew, 0);
    this.crews = new Weebles(Array.from({ length: all }, (_, i) => ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#8a4fb0', '#f08a3c'][i % 6]), 57);
    stage.group.add(this.crews.group);
    this.move(0, 0);
  }

  /** The one that's being filled lies along the road, its top a little up already. */
  private lay(fiesta: Fiesta, breath = 0) {
    const { x, z } = fiesta.at(FILLING.a + MOUTH.on, FILLING.l);
    const rises = 0.33 + breath * 0.012;
    const out = new THREE.Vector3(fiesta.dx * Math.cos(rises), Math.sin(rises), fiesta.dz * Math.cos(rises));
    const side = new THREE.Vector3(fiesta.dz, 0, -fiesta.dx);
    const over = new THREE.Vector3().crossVectors(out, side);
    this.filling.matrix.makeBasis(over.multiplyScalar(0.72 + breath * 0.02), out, side.multiplyScalar(1.04 - breath * 0.01));
    this.filling.matrix.setPosition(x, this.stage.o.ground(x, z) + MOUTH.up, z);
    this.filling.matrixWorldNeedsUpdate = true;
  }

  /** `x`, `z` is where the rider is */
  update(dt: number, time: number, fiesta: Fiesta, x: number, z: number) {
    const away = Math.hypot(x - this.middle.x, z - this.middle.z);
    if (away > MOVES_M) return;
    if (away < SETS_OUT_M) this.goes = true;
    else if (away > COMES_BACK_M) this.goes = false;
    this.up = climbed(this.up, this.goes, dt);
    this.move(time, dt);
    this.lay(fiesta, Math.sin(time * 0.9) + Math.sin(time * 2.3) * 0.4);
  }

  private move(time: number, dt: number) {
    const { balloons, base, m, q, turn, p, v, one } = this;
    const [glows, more] = GLOW[this.stage.o.dusk ? 'dusk' : 'day'];
    let who = 0;
    let held = 0;
    balloons.forEach((b, i) => {
      p.set(b.x, b.y, b.z);
      let lean = LEANS[0] + LEANS[1] * gustOn(b.x, b.z, time);
      let burns = burning(time, b.phase);
      let spin = b.phase;
      if (b.how === 'tethered') p.y += tetheredUp(time, b.phase * 2.4);
      if (b.how === 'launch') {
        const [ex, ez] = blown(this.up);
        p.set(b.x + ex, b.y + this.up, b.z + ez);
        // off the ground the wind only takes it along
        lean /= 1 + this.up;
        spin += this.up * 0.012;
        if (this.goes && this.up < 60 && dt) burns = Math.max(burns, 0.85);
      }
      if (b.how === 'aloft') {
        const t = time * 0.04 + b.phase;
        p.set(b.x + Math.sin(t) * WANDERS_M, b.y + Math.sin(time * 0.21 + b.phase) * 4, b.z + Math.cos(t * 0.8) * WANDERS_M);
        lean = 0;
        spin += time * 0.02;
      }
      q.setFromAxisAngle(this.tips, lean).multiply(turn.setFromAxisAngle(v.set(0, 1, 0), spin));
      base.compose(p, q, one);
      this.baskets.setMatrixAt(i, base);
      b.cloth.matrix.copy(base).multiply(m.makeTranslation(0, BASKET.mouth, 0));
      b.cloth.matrixWorldNeedsUpdate = true;
      b.mat.emissiveIntensity = glows + more * burns;
      const high = burns * (0.85 + 0.15 * Math.sin(time * 31 + i));
      this.fires.setMatrixAt(i, m.makeScale(burns && 0.7 + 0.3 * burns, high, burns && 0.7 + 0.3 * burns).setPosition(0, BASKET.burner + 0.3, 0).premultiply(base));
      for (let j = 0; j < b.crew; j++) {
        // by the rim, looking out over it
        const side = j ? 1 : -1;
        v.set(side * 0.4, BASKET.floor, side * 0.18).applyMatrix4(base);
        this.crews.place(who++, v.x, v.y, v.z, { ry: spin + side * (Math.PI / 2) + Math.sin(time * 0.3 + who) * 0.5, tall: TALL_M });
      }
      if (b.how !== 'tethered') return;
      for (let j = 0; j < HELD; j++) {
        const s = this.stakes[held];
        // to the near side of its rim
        v.set(s.x - p.x, 0, s.z - p.z).setLength(BASKET.half);
        v.set(p.x + v.x, p.y + BASKET.rim - 0.2, p.z + v.z).sub(s);
        const long = v.length();
        q.setFromUnitVectors(UP, v.divideScalar(long));
        this.held.setMatrixAt(held++, m.compose(s, q, v.set(0.05, long, 0.05)));
      }
    });
    for (const mesh of [this.baskets, this.fires, this.held]) mesh.instanceMatrix.needsUpdate = true;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
