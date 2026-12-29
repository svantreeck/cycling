/** What stands on the horizon beyond the modeled ground: green hills, bare ridges or snowy mountains. */
import * as THREE from 'three/webgpu';
import type { HorizonKind } from './looks';
import { asLand } from './shaders';
import { snowcapped } from './snowline';
import { peaksFor, type Terrain } from './terrain';

/** How far you can see: past all of this from the other side of any route, or mountains would come and go as you turn (m). */
export const FAR_M = 14_000;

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

/** A rugged peak within a cone 1 high and 1 in radius: ridges and gullies from the top to the foot. */
export function crag(rand: () => number) {
  const [AROUND, RINGS] = [14, 6];
  const g = new THREE.ConeGeometry(1, 1, AROUND, RINGS, true).translate(0, 0.5, 0);
  // every other line down it is a gully; the ridges between them are uneven
  const ridge = Array.from({ length: AROUND }, (_, i) => (i % 2 ? 0.62 + rand() * 0.14 : 0.86 + rand() * 0.14));
  const p = g.getAttribute('position');
  for (let j = 1; j <= RINGS; j++) {
    const jag = Array.from({ length: AROUND }, () => 0.7 + rand() * 0.3);
    for (let i = 0; i <= AROUND; i++) {
      const k = j * (AROUND + 1) + i;
      const f = ridge[i % AROUND] * (j < RINGS ? jag[i % AROUND] : 1);
      p.setXYZ(k, p.getX(k) * f, p.getY(k), p.getZ(k) * f);
    }
  }
  return g;
}

export function buildHorizon(kind: HorizonKind, t: Terrain, size: number, color: string, rand: () => number): THREE.Group {
  const rises = horizonFor(kind, t, size, rand);
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, some: Rise[], tint: () => THREE.Color) => {
    const mesh = new THREE.InstancedMesh(geo, mat, some.length);
    some.forEach((r, i) => {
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
    // three mountains, each used many times over
    const mat = asLand(snowcapped(new THREE.MeshLambertMaterial({ flatShading: true }), snow, '#f4f6fa'));
    for (let i = 0; i < 3; i++) add(crag(rand), mat, rises.filter((_, j) => j % 3 === i), () => base);
  } else {
    // no two quite the same shade
    add(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), asLand(new THREE.MeshLambertMaterial({ flatShading: true })), rises, () => base.clone().offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.05));
  }
  return group;
}
