/** The pandas in the bamboo: eating, climbing, tumbling and asleep, behind a low fence with people looking on. */
import * as THREE from 'three/webgpu';
import type { Person } from '../folk';
import { BLOB, BOX, cyl, Kit, LEAFY, pick, rng, SLAB } from '../kit';
import { boulder } from '../rocks';
import { moves } from '../scenery';
import { bambooClump } from './parts';
import { kits, yard, type JadeStage, type Move } from './stage';

const WHITE = '#f5f1e8';
const BLACK = '#26242a';
const CANE = cyl(5);
/** they move while you're this near (m) */
const MOVE_M = 260;

export type PandaPose = 'sit' | 'walk' | 'lie';

/** A panda, facing +z, 1.5 m tall when it sits. */
export function panda(k: Kit, pose: PandaPose) {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, w: number) => {
    k.tube(cyl(7), BLACK, a, b, w);
    k.add(BLOB, BLACK, { x: b.x, y: b.y, z: b.z, sx: w * 1.35, sy: w * 1.25, sz: w * 1.35 });
  };
  const head = (x: number, y: number, z: number, tip = 0) => {
    k.push(x, y, z, 0, tip);
    k.add(LEAFY, WHITE, { sx: 0.82, sy: 0.72, sz: 0.7 });
    k.add(BLOB, WHITE, { y: -0.12, z: 0.3, sx: 0.38, sy: 0.28, sz: 0.3 });
    k.add(BLOB, BLACK, { y: -0.04, z: 0.445, sx: 0.13, sy: 0.09, sz: 0.08 });
    for (const s of [-1, 1]) {
      k.add(BLOB, BLACK, { x: s * 0.33, y: 0.32, z: -0.03, sx: 0.27, sy: 0.27, sz: 0.16 });
      k.add(BLOB, BLACK, { x: s * 0.19, y: 0.05, z: 0.3, rz: s * 0.6, sx: 0.18, sy: 0.25, sz: 0.14 });
      k.add(BLOB, '#ffffff', { x: s * 0.175, y: 0.075, z: 0.37, sx: 0.045, sy: 0.045, sz: 0.03 });
    }
    k.pop();
  };
  if (pose === 'sit') {
    k.add(LEAFY, WHITE, { y: 0.55, sx: 1.12, sy: 1.15, sz: 0.98 });
    k.add(LEAFY, BLACK, { y: 0.9, z: -0.02, sx: 0.98, sy: 0.44, sz: 0.86 });
    head(0, 1.34, 0.1);
    for (const s of [-1, 1]) {
      limb(v(s * 0.34, 0.24, 0.2), v(s * 0.46, 0.2, 0.72), 0.34);
      limb(v(s * 0.42, 0.9, 0.1), v(s * 0.16, 0.86, 0.58), 0.25);
    }
    // a cane of bamboo, on its way in
    k.tube(CANE, '#8fb552', v(-0.42, 0.62, 0.66), v(0.42, 1.22, 0.56), 0.075);
    for (let i = 0; i < 4; i++) k.add(SLAB, '#6fae45', { x: 0.45 + (i % 2) * 0.14, y: 1.2 + i * 0.05, z: 0.55, rz: 0.5 - i * 0.5, sx: 0.32, sy: 0.02, sz: 0.09 });
  } else if (pose === 'walk') {
    k.add(LEAFY, WHITE, { y: 0.74, z: -0.1, sx: 0.92, sy: 0.88, sz: 1.45 });
    k.add(LEAFY, BLACK, { y: 0.8, z: 0.34, sx: 0.94, sy: 0.9, sz: 0.44 });
    head(0, 0.95, 0.86, 0.15);
    for (const s of [-1, 1]) {
      limb(v(s * 0.28, 0.62, 0.34), v(s * 0.29, 0.13, 0.42 + s * 0.12), 0.3);
      limb(v(s * 0.28, 0.6, -0.5), v(s * 0.3, 0.13, -0.52 - s * 0.12), 0.32);
    }
    k.add(BLOB, WHITE, { y: 0.85, z: -0.82, sx: 0.2, sy: 0.2, sz: 0.2 });
  } else {
    // on its back, feet in the air
    k.add(LEAFY, WHITE, { y: 0.42, sx: 1.05, sy: 0.84, sz: 1.2 });
    k.add(LEAFY, BLACK, { y: 0.42, z: -0.42, sx: 0.96, sy: 0.76, sz: 0.36 });
    head(0, 0.42, -0.86, -1.15);
    for (const s of [-1, 1]) {
      limb(v(s * 0.34, 0.6, 0.34), v(s * 0.46, 1.05, 0.5), 0.31);
      limb(v(s * 0.36, 0.6, -0.36), v(s * 0.52, 1, -0.24), 0.25);
    }
  }
}

export function buildPandas(stage: JadeStage): Move {
  const rand = rng(1401);
  /** those that move: a rolling cub, and those that chew */
  const lively: { mesh: THREE.Object3D; x: number; y: number; z: number; ry: number; does: 'chew' | 'roll'; phase: number }[] = [];
  const shapes = (['sit', 'lie'] as const).map((pose) => {
    const k = new Kit();
    panda(k, pose);
    return k.build(stage.closed)!;
  });
  const middles: { x: number; z: number }[] = [];
  for (const id of ['grove', 'glade'] as const) {
    const at = yard(stage, id);
    middles.push(at);
    const set = kits(stage);
    const [w, d] = [at.along - 1, at.deep - 1];
    set.in(at, at.ry, () => {
      const { k } = set;
      // the fence in front, low enough to see over
      for (let x = -w; x < w - 0.1; x += 2.2) {
        k.add(CANE, '#a8924a', { x, y: -0.4, z: d, sx: 0.17, sy: 1.5, sz: 0.17 });
        for (const up of [0.4, 0.85]) k.tube(CANE, '#c9b566', new THREE.Vector3(x, up, d), new THREE.Vector3(Math.min(w, x + 2.3), up, d), 0.1);
      }
      for (let i = 0; i < 13; i++) {
        const [x, z] = [-w + rand() * w * 2, -d + rand() * d * 0.5];
        bambooClump(k, rand, x, 0, z, 7.5 + rand() * 4.5);
      }
      // rocks, a pool, and logs to climb on
      for (let i = 0; i < 11; i++) boulder(k, pick(rand, ['#a19a8c', '#8f8a80', '#b0a898']), { x: 9 + Math.cos(i * 0.6) * 4.2, y: 0.1, z: 1 + Math.sin(i * 0.6) * 3, ry: i, sx: 1.3, sy: 0.75, sz: 1.1 }, 0.4);
      k.add(cyl(12), '#5fa9b8', { x: 9, y: 0, z: 1, sx: 7.6, sy: 0.12, sz: 5.4 });
      for (const [x, z] of [[-13, -1], [-9, -1], [-13, -4], [-9, -4]]) k.add(cyl(7), '#8a6a4a', { x, y: -0.3, z, sx: 0.36, sy: 2.4, sz: 0.36 });
      for (let i = 0; i < 9; i++) k.tube(cyl(7), i % 2 ? '#9a7850' : '#8a6a4a', new THREE.Vector3(-13.4 + i * 0.6, 2, 0), new THREE.Vector3(-13.4 + i * 0.6, 2, -5), 0.5);
      k.tube(cyl(7), '#9a7850', new THREE.Vector3(-8.6, 2, -2), new THREE.Vector3(-3.2, -0.2, 1), 0.55);
      for (const [x, y, z, ry, pose, s] of [
        [-11.5, 2.2, -2, 0.3, 'lie', 1],
        [-2, 0, -4, 1.1, 'walk', 1.05],
        [15, 0, 5, -0.8, 'walk', 0.95],
        [19, 0, -3, 0.2, 'sit', 1.1],
        [-18, 0, 5, 1.6, 'walk', 0.55],
      ] as const) {
        k.push(x, y, z, ry, 0, s);
        panda(k, pose);
        k.pop();
      }
      // what's left of lunch
      for (let i = 0; i < 26; i++) k.tube(CANE, pick(rand, ['#8fb552', '#a5bf62', '#7fa648']), new THREE.Vector3(-1 + (rand() - 0.5) * 11, 0.06 + rand() * 0.16, 6 + (rand() - 0.5) * 4), new THREE.Vector3(-1 + (rand() - 0.5) * 11, 0.12, 6 + (rand() - 0.5) * 4).lerp(new THREE.Vector3(0, 0.1, 6), 0.4), 0.07);
      // a board about them
      k.add(BOX, '#6b4a33', { x: w - 5, y: -0.4, z: d + 1.1, sx: 0.12, sy: 1.6, sz: 0.12 });
      k.add(SLAB, '#f3ecdc', { x: w - 5, y: 1.3, z: d + 1.2, rx: -0.35, sx: 1.3, sy: 0.85, sz: 0.07 });
      k.push(w - 5, 1.33, d + 1.25, 0, -0.35);
      k.add(BLOB, '#26242a', { x: -0.25, sx: 0.34, sy: 0.34, sz: 0.04 });
      for (const y of [0.16, 0, -0.16]) k.add(SLAB, '#6b4a33', { x: 0.28, y, sx: 0.5, sy: 0.05, sz: 0.04 });
      k.pop();
    });
    set.done({ x: at.x, z: at.z, m: 700 });

    for (const [x, z, a, s, does] of [
      [-4, 6.5, 0.4, 1.05, 'chew'],
      [0.5, 7.5, -0.1, 1.1, 'chew'],
      [4.2, 6, -0.5, 0.6, 'chew'],
      [3, 2, 0, 0.55, 'roll'],
    ] as const) {
      const own = shapes[does === 'roll' ? 1 : 0];
      const mesh = moves(new THREE.Mesh(own.geometry, own.material));
      mesh.castShadow = mesh.receiveShadow = !stage.o.low;
      mesh.scale.setScalar(s);
      const p = at.at(x, z);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(0, at.turn(a), 0, 'YXZ');
      stage.group.add(mesh);
      lively.push({ mesh, ...p, ry: at.turn(a), does, phase: rand() * 9 });
    }
    /** on the slabs along the fence (ways.ts), which lie as the ground does */
    const onWalk = (lx: number, lz: number) => {
      const p = at.at(lx, lz);
      return { ...p, y: stage.o.ground(p.x, p.z) + 0.07 };
    };
    const people: Person[] = [];
    for (let i = 0; i < 9; i++) people.push({ ...onWalk(-14 + i * 3.4 + rand(), d + 1.4 + rand() * 0.5), ry: at.turn(Math.PI + (rand() - 0.5) * 0.8), does: i % 3 ? undefined : 'jump', size: i % 3 ? 1 : 0.68, wears: i === 4 ? 'ranger' : undefined });
    stage.people(people, 1402 + middles.length);
  }
  return (time, x, z) => {
    const near = middles.some((p) => Math.hypot(p.x - x, p.z - z) < MOVE_M);
    for (const { mesh, ...p } of lively) {
      mesh.visible = near;
      if (!near) continue;
      const t = time + p.phase;
      if (p.does === 'chew') mesh.rotation.set(Math.sin(t * 5) * 0.045, p.ry + Math.sin(t * 0.6) * 0.18, Math.sin(t * 1.1) * 0.05, 'YXZ');
      else {
        // rolls over to one side and back
        const roll = Math.sin(t * 0.9) * 2.6;
        mesh.rotation.set(0, p.ry, roll, 'YXZ');
        mesh.position.set(p.x - Math.cos(p.ry) * roll * 0.28, p.y + Math.abs(Math.sin(roll / 2)) * 0.32, p.z + Math.sin(p.ry) * roll * 0.28);
      }
    }
  };
}
