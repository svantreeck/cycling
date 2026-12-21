/**
 * People in one place, like the square or the beach. All of them together are two draw calls, and only those who do
 * something, near enough to see it, are moved.
 */
import * as THREE from 'three';
import { BLOB, cyl, pick, rng, Y } from '../kit';

const SHIRTS = ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#f6f1e4', '#8a4fb0', '#f08a3c', '#2fb0a8', '#e87aa4', '#39435c'];
const SKINS = ['#f1c7a5', '#d9a47e', '#a86f4c', '#6b4530'];

/** they move while the rider is within this of the middle of them, and are drawn within the second (m) */
export const MOVE_M = 360;
export const SEE_M = 900;
/** someone cheers when the rider is this close (m) */
const CHEER_M = 45;

export interface Person {
  x: number;
  y: number;
  z: number;
  /** which way they face: 0 is +z */
  ry: number;
  /** on their feet, unless it says so */
  pose?: 'sit' | 'lie' | 'swim';
  /** strolls to here and back */
  to?: { x: number; y: number; z: number };
  /** strolls round a circle */
  round?: { x: number; z: number; r: number; dir: 1 | -1 };
  /** jumps about, or cheers when the rider comes by */
  does?: 'jump' | 'cheer';
  /** 1 for a grown-up */
  size?: number;
  /** m/s */
  speed?: number;
  shirt?: string;
}

const moves = (p: Person) => !!(p.to || p.round || p.does || p.pose === 'swim');

export class Folk {
  readonly group = new THREE.Group();
  readonly people: Person[];
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  /** those who move, and how far into it each one starts (s) */
  private movers: number[];
  private phase: number[];
  private centre = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(people: Person[], seed: number, shadows: boolean) {
    const rand = rng(seed);
    const n = people.length;
    // every other one first, so that drawing only the first half thins them out everywhere
    this.people = [...people.filter((_, i) => i % 2 === 0), ...people.filter((_, i) => i % 2)];
    this.phase = this.people.map(() => rand() * 100);
    this.movers = this.people.flatMap((p, i) => (moves(p) ? [i] : []));
    this.bodies = new THREE.InstancedMesh(cyl(6, 0.4), new THREE.MeshLambertMaterial({ flatShading: true }), n);
    this.heads = new THREE.InstancedMesh(BLOB, new THREE.MeshLambertMaterial({ flatShading: true }), n);
    this.bodies.castShadow = shadows;
    const c = new THREE.Color();
    this.people.forEach((p, i) => {
      this.bodies.setColorAt(i, c.set(p.shirt ?? pick(rand, SHIRTS)));
      this.heads.setColorAt(i, c.set(pick(rand, SKINS)));
      this.centre.x += p.x / n;
      this.centre.z += p.z / n;
      this.place(i, this.phase[i], false);
    });
    for (const m of [this.bodies, this.heads]) {
      m.computeBoundingSphere();
      // room for them to walk about in
      m.boundingSphere!.radius += 90;
      this.group.add(m);
    }
  }

  /** half of them go home */
  setLow() {
    this.bodies.count = this.heads.count = Math.ceil(this.people.length / 2);
    this.movers = this.movers.filter((i) => i < this.bodies.count);
  }

  /** how many are drawn */
  get count() {
    return this.bodies.count;
  }

  /** `x`, `z` is where the rider is. Says how many were moved. */
  update(time: number, x: number, z: number) {
    const far = Math.hypot(x - this.centre.x, z - this.centre.z);
    this.group.visible = far < SEE_M;
    if (far > MOVE_M) return 0;
    for (const i of this.movers) {
      const p = this.people[i];
      this.place(i, time + this.phase[i], Math.hypot(p.x - x, p.z - z) < CHEER_M);
    }
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    return this.movers.length;
  }

  /** where someone is after `t` seconds, and which way they face */
  private spot(p: Person, t: number, near: boolean) {
    const speed = p.speed ?? 1.2;
    const step = Math.abs(Math.sin(t * 6)) * 0.05;
    if (p.to) {
      // there and back, turning at each end
      const u = ((t * speed) / Math.hypot(p.to.x - p.x, p.to.z - p.z)) % 2;
      const f = u < 1 ? u : 2 - u;
      const ry = Math.atan2(p.to.x - p.x, p.to.z - p.z) + (u < 1 ? 0 : Math.PI);
      return { x: p.x + (p.to.x - p.x) * f, y: p.y + (p.to.y - p.y) * f + step, z: p.z + (p.to.z - p.z) * f, ry };
    }
    if (p.round) {
      const { x, z, r, dir } = p.round;
      const a = ((t * speed) / r) * dir;
      return { x: x + Math.cos(a) * r, y: p.y + step, z: z + Math.sin(a) * r, ry: Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir) };
    }
    let up = 0;
    if (p.does === 'jump') up = Math.max(0, Math.sin(t * 4)) * 0.5;
    if (p.does === 'cheer' && near) up = Math.max(0, Math.sin(t * 7)) * 0.28;
    if (p.pose === 'swim') up = Math.sin(t * 1.6) * 0.09 - 0.1;
    return { x: p.x, y: p.y + up, z: p.z, ry: p.ry };
  }

  private place(i: number, t: number, near: boolean) {
    const person = this.people[i];
    const { x, y, z, ry } = this.spot(person, t, near);
    const { m, q, s, p } = this;
    if (person.pose === 'lie') {
      q.setFromEuler(this.e.set(Math.PI / 2, ry, 0, 'YXZ'));
      this.bodies.setMatrixAt(i, m.compose(p.set(x, y + 0.17, z), q, s.set(0.52, 1.35, 0.3)));
      this.heads.setMatrixAt(i, m.compose(p.set(x - Math.sin(ry) * 0.2, y + 0.24, z - Math.cos(ry) * 0.2), q, s.set(0.34, 0.36, 0.34)));
      return;
    }
    q.setFromAxisAngle(Y, ry);
    const k = person.size ?? 1;
    const tall = person.pose === 'sit' ? 0.8 : person.pose === 'swim' ? 0.3 : 1.3;
    this.bodies.setMatrixAt(i, m.compose(p.set(x, y - 0.05, z), q, s.set(0.55 * k, tall * k, 0.4 * k)));
    this.heads.setMatrixAt(i, m.compose(p.set(x, y + (tall + 0.17) * k, z), q, s.set(0.36 * k, 0.4 * k, 0.36 * k)));
  }
}
