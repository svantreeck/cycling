/** What stands on the horizon beyond the modelled ground: green hills, bare ridges or snowy mountains. */
import * as THREE from 'three';
import type { HorizonKind } from './looks';
import { peaksFor, type Terrain } from './terrain';

const SHAPES: Record<HorizonKind, { count: number; /** × a peak's radius, along the horizon and away from it */ wide: number; deep: number; /** × its height */ tall: number; /** how much of it is under snow, from the top */ snow?: number }> = {
  hills: { count: 60, wide: 1.3, deep: 0.9, tall: 0.3 },
  ridges: { count: 44, wide: 2.6, deep: 0.9, tall: 0.36 },
  peaks: { count: 46, wide: 0.85, deep: 0.85, tall: 1.15, snow: 0.36 },
  alps: { count: 40, wide: 1.5, deep: 1, tall: 0.95, snow: 0.55 },
};

/** One hill, ridge or peak: half its width along the horizon and away from it, and its height (m). */
export interface Rise {
  x: number;
  z: number;
  wide: number;
  deep: number;
  tall: number;
  /** turn about the vertical; `wide` lies along x before it */
  turn: number;
}

/** Where they all stand: on the plain, long side on to the loop. `size` is the route's own (1 = normal), for mountains. */
export function horizonFor(kind: HorizonKind, t: Terrain, size: number, rand: () => number): Rise[] {
  const shape = SHAPES[kind];
  const cx = (t.minX + t.maxX) / 2;
  const cz = (t.minZ + t.maxZ) / 2;
  return peaksFor(t, rand, shape.count).map((pk) => ({
    x: pk.x,
    z: pk.z,
    wide: pk.radius * shape.wide,
    deep: pk.radius * shape.deep,
    tall: pk.height * shape.tall * (shape.snow ? size : 1),
    turn: Math.PI / 2 - Math.atan2(pk.z - cz, pk.x - cx) + (rand() - 0.5) * 0.5,
  }));
}

export function buildHorizon(kind: HorizonKind, t: Terrain, size: number, color: string, rand: () => number): THREE.Group {
  const rises = horizonFor(kind, t, size, rand);
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const add = (geo: THREE.BufferGeometry, tint: () => THREE.Color) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), rises.length);
    rises.forEach((r, i) => {
      // the foot is sunk a little, so it never shows a gap
      m.compose(new THREE.Vector3(r.x, t.plainY - 4, r.z), q.setFromAxisAngle(up, r.turn), new THREE.Vector3(r.wide, r.tall, r.deep));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint());
    });
    group.add(mesh);
  };
  const base = new THREE.Color(color);
  const { snow } = SHAPES[kind];
  if (snow) {
    const white = new THREE.Color('#f4f6fa');
    // a cone in two parts, rock below and snow above, meeting at the snow line
    add(new THREE.CylinderGeometry(snow, 1, 1 - snow, 6, 1, true).translate(0, (1 - snow) / 2, 0), () => base);
    add(new THREE.ConeGeometry(snow, snow, 6, 1, true).translate(0, 1 - snow / 2, 0), () => white);
  } else {
    // no two quite the same shade
    add(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), () => base.clone().offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.05));
  }
  return group;
}
