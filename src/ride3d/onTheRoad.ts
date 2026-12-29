/** For the tests: what there is over the roads of a scene, from its triangles. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';

export interface Spot {
  route: Route;
  /** along the road and to the right of its middle (m) */
  d: number;
  l: number;
  x: number;
  y: number;
  z: number;
}

const CELL_M = 6;
/** every so far along the road, off its points, and across it, a little off its middle, where two halves of it may meet (m) */
const EVERY_M = 1;
export const MIDDLE_M = 0.05;
export const ACROSS_M = [-2.6, -1.3, MIDDLE_M, 1.3, 2.6];
export const spotsAlong = ({ lengthM }: Route) => Array.from({ length: Math.ceil((lengthM - 0.37) / EVERY_M) }, (_, i) => 0.37 + i * EVERY_M);

/**
 * Go through every triangle, where it was last drawn, over one of those roads' spots, or one of `more`, from `low` to `high` above the road there:
 * `found` is told how far `up` it is. What stands straight up (`upright`) counts for spots within 0.4 m of it.
 */
export function overRoads(roads: Route[], things: THREE.Object3D[], [low, high]: [number, number], found: (spot: Spot, mesh: THREE.Mesh, up: number, upright: boolean) => void, more: Spot[] = []) {
  // numbers for the squares and plain sums below, as there are millions of triangles to go through
  const grid = new Map<number, Spot[]>();
  const cell = (m: number) => Math.floor(m / CELL_M);
  const key = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
  const add = (spot: Spot) => {
    const k = key(cell(spot.x), cell(spot.z));
    const had = grid.get(k);
    if (had) had.push(spot);
    else grid.set(k, [spot]);
  };
  for (const route of roads)
    for (const d of spotsAlong(route)) {
      const p = routeAt(route, d);
      for (const l of ACROSS_M) add({ route, d, l, x: p.x - p.dz * l, y: p.y, z: p.z + p.dx * l });
    }
  more.forEach(add);
  const nearRoad = (x0: number, x1: number, z0: number, z1: number) => {
    for (let a = cell(x0); a <= cell(x1); a++) for (let b = cell(z0); b <= cell(z1); b++) if (grid.has(key(a, b))) return true;
    return false;
  };
  const meshes = new Set<THREE.Mesh>();
  for (const o of things)
    o.traverse((x) => {
      if ((x as THREE.Mesh).isMesh && (x as THREE.Mesh).geometry.getAttribute('position')) meshes.add(x as THREE.Mesh);
    });
  const [at, own] = [new THREE.Matrix4(), new THREE.Matrix4()];
  const ball = new THREE.Sphere();
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const { geometry: g } = mesh;
    const many = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    const [pos, index] = [g.getAttribute('position'), g.index];
    if (!g.boundingSphere) g.computeBoundingSphere();
    // where its corners are
    const [px, py, pz] = [0, 1, 2].map(() => new Float64Array(pos.count));
    for (let i = 0; i < (many ? many.count : 1); i++) {
      at.copy(mesh.matrixWorld);
      if (many) at.multiply((many.getMatrixAt(i, own), own));
      const { center: c, radius: r } = ball.copy(g.boundingSphere!).applyMatrix4(at);
      // a leaf or a pebble may lie there
      if (r < 0.25) continue;
      if (r < 12 && !nearRoad(c.x - r, c.x + r, c.z - r, c.z + r)) continue;
      for (let n = 0; n < pos.count; n++) {
        v.fromBufferAttribute(pos, n).applyMatrix4(at);
        [px[n], py[n], pz[n]] = [v.x, v.y, v.z];
      }
      // the ground's list also has it in larger squares, for further off
      const to = Math.min((index ?? pos).count, g.drawRange.start + g.drawRange.count);
      for (let t = g.drawRange.start; t < to; t += 3) {
        const [n0, n1, n2] = [index ? index.getX(t) : t, index ? index.getX(t + 1) : t + 1, index ? index.getX(t + 2) : t + 2];
        const [ax, bx, cx, az, bz, cz] = [px[n0], px[n1], px[n2], pz[n0], pz[n1], pz[n2]];
        const [x0, x1, z0, z1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(az, bz, cz), Math.max(az, bz, cz)];
        // the plain, and the hills far off
        if (x1 - x0 > 60 || z1 - z0 > 60) continue;
        if (!nearRoad(x0, x1, z0, z1)) continue;
        const [xs, ys, zs] = [[ax, bx, cx], [py[n0], py[n1], py[n2]], [az, bz, cz]];
        const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
        const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        const upright = Math.abs(area) <= 0.02 * (y1 - y0);
        for (let a = cell(x0); a <= cell(x1); a++)
          for (let b = cell(z0); b <= cell(z1); b++)
            for (const s of grid.get(key(a, b)) ?? []) {
              if (y1 < s.y + low || y0 > s.y + high) continue;
              let up = Math.max(low, y0 - s.y);
              if (upright) {
                if (s.x < x0 - 0.4 || s.x > x1 + 0.4 || s.z < z0 - 0.4 || s.z > z1 + 0.4) continue;
                // how far off the line it stands on, seen from above
                const [dx, dz] = [x1 - x0, z1 - z0];
                const far = xs.indexOf(x0) >= 0 && dx >= dz ? xs.indexOf(x0) : zs.indexOf(z0);
                const other = dx >= dz ? xs.indexOf(x1) : zs.indexOf(z1);
                const [ex, ez] = [xs[other] - xs[far], zs[other] - zs[far]];
                if (Math.abs((s.x - xs[far]) * ez - (s.z - zs[far]) * ex) / (Math.hypot(ex, ez) || 1) > 0.4) continue;
              } else {
                const wa = ((xs[1] - s.x) * (zs[2] - s.z) - (xs[2] - s.x) * (zs[1] - s.z)) / area;
                const wb = ((xs[2] - s.x) * (zs[0] - s.z) - (xs[0] - s.x) * (zs[2] - s.z)) / area;
                if (wa < 0 || wb < 0 || wa + wb > 1) continue;
                up = wa * ys[0] + wb * ys[1] + (1 - wa - wb) * ys[2] - s.y;
                if (up < low || up > high) continue;
              }
              found(s, mesh, up, upright);
            }
      }
    }
  }
}
