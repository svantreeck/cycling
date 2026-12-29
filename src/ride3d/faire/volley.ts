/** The archers' arrows: each of them shoots three at their own target, a while apart, and then goes to fetch them. */
import * as THREE from 'three/webgpu';
import { CONE8, cyl, Kit, SLAB } from '../kit';
import { moves } from '../scenery';
import { LANES, TARGET } from './green';
import { PAINTS } from './heraldry';
import { RANGE, type Faire } from './land';

/** how many each shoots, how long apart, and how long it is until the first of them again (s) */
const SHOTS = 3;
const [EVERY_S, ROUND_S] = [3.3, 15];
/** they're drawn out of the target this long before the next round, and the archers don't all shoot at once (s) */
const DRAWN_S = 1.4;
const APART_S = 0.85;
/** how long one is in the air, and how far it rises over a straight line (s, m) */
const FLIES_S = 0.8;
const RISE_M = 0.85;
/** from the bow to where it sticks: how far on along the road, and how high (m) */
const FROM = { a: RANGE.from + 0.9, y: 0.92 };
const TO_A = RANGE.to - 0.28;
const LONG_M = 0.95;

/** a number from 0 to 1 that looks like chance, the same each time */
const chance = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** An arrow, its tip at the origin and pointing to +z. */
function arrow() {
  const k = new Kit();
  k.add(cyl(5).clone().rotateX(Math.PI / 2), '#e0c08e', { z: -LONG_M, sx: 0.035, sy: 0.035, sz: LONG_M });
  k.add(CONE8, '#8b949b', { z: -0.1, rx: Math.PI / 2, sx: 0.06, sy: 0.14, sz: 0.06 });
  for (const [i, color] of [PAINTS.red, PAINTS.white, PAINTS.red].entries()) k.add(SLAB, color, { x: Math.sin(i * 2.09) * 0.05, y: Math.cos(i * 2.09) * 0.05, z: -LONG_M + 0.13, rz: -i * 2.09, sx: 0.012, sy: 0.09, sz: 0.24 });
  return k;
}

export class Volley {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();
  private spot = { x: 0, z: 0 };
  /** the way they fly, and the heights they're shot from and at in each lane */
  private way: number;
  private from: number[];
  private to: number[];

  constructor(
    private faire: Faire,
    paint: THREE.Material,
    private ground: (x: number, z: number) => number,
  ) {
    this.mesh = moves(new THREE.InstancedMesh(arrow().build(paint)!.geometry, paint, LANES.length * SHOTS));
    this.mesh.frustumCulled = false;
    this.way = Math.atan2(faire.dx, faire.dz);
    this.from = LANES.map((l) => this.up(FROM.a, l) + FROM.y);
    this.to = LANES.map((l) => this.up(RANGE.to, l) + TARGET.y);
    this.update(0);
  }
  private up(a: number, l: number) {
    const { x, z } = this.faire.at(a, l);
    return this.ground(x, z);
  }

  update(time: number) {
    const { faire, m, e, spot } = this;
    for (let i = 0; i < LANES.length; i++) {
      const t = time + ROUND_S - i * APART_S;
      const round = Math.floor(t / ROUND_S);
      const into = t - round * ROUND_S;
      for (let j = 0; j < SHOTS; j++) {
        const since = into - 0.6 - j * EVERY_S;
        const there = since >= 0 && into < ROUND_S - DRAWN_S;
        const u = Math.min(1, Math.max(0, since / FLIES_S));
        // where on the target it goes, nearer the middle than the edge
        const n = round * 31 + i * 7 + j * 3;
        const turn = chance(n) * Math.PI * 2;
        const off = chance(n + 0.5) * TARGET.r * 0.72;
        const l = LANES[i] + Math.cos(turn) * off * u;
        const y0 = this.from[i];
        const y1 = this.to[i] + Math.sin(turn) * off;
        const a = FROM.a + (TO_A - FROM.a) * u;
        const y = y0 + (y1 - y0) * u + RISE_M * 4 * u * (1 - u);
        const falls = (y1 - y0 + RISE_M * 4 * (1 - 2 * u)) / (TO_A - FROM.a);
        faire.into(spot, a, l);
        m.makeRotationFromEuler(e.set(-Math.atan(falls), this.way, 0, 'YXZ'));
        // those that aren't there are under the ground
        m.setPosition(spot.x, there ? y : y0 - 6, spot.z);
        this.mesh.setMatrixAt(i * SHOTS + j, m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
