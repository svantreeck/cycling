/** Shapes that follow a line: the railway's track and viaducts, the river's bridges. */
import * as THREE from 'three';
import type { Col } from './kit';

/**
 * Coloured four-sided faces laid along a line (a railway, a river or the road): every corner is a distance along it, how far right, and a
 * height.
 */
export class Sweep {
  private pos: number[] = [];
  private col: number[] = [];
  private c = new THREE.Color();

  constructor(private line: { at: (s: number) => { x: number; y: number; z: number; dx: number; dz: number } }) {}

  point(s: number, l: number, y: number): THREE.Vector3 {
    const p = this.line.at(s);
    return new THREE.Vector3(p.x - p.dz * l, y, p.z + p.dx * l);
  }

  face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: Col) {
    this.c.set(color);
    for (const v of [a, b, c, b, d, c]) {
      this.pos.push(v.x, v.y, v.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  /** the outline `[right, up from the line][]` carried from s0 to s1; `colors` has one for each of its sides */
  carry(s0: number, s1: number, outline: [number, number][], colors: Col[], step = 4) {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    for (let i = 0; i < n; i++) {
      const [a, b] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
      const [ya, yb] = [this.line.at(a).y, this.line.at(b).y];
      for (let k = 0; k + 1 < outline.length; k++) {
        const [[l0, u0], [l1, u1]] = [outline[k], outline[k + 1]];
        this.face(this.point(a, l0, ya + u0), this.point(b, l0, yb + u0), this.point(a, l1, ya + u1), this.point(b, l1, yb + u1), colors[k % colors.length]);
      }
    }
  }

  /** a square beam between two points, `w` thick */
  beam(a: THREE.Vector3, b: THREE.Vector3, w: number, color: Col) {
    const along = new THREE.Vector3().subVectors(b, a).normalize();
    const side = Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(along, side).normalize().multiplyScalar(w / 2);
    const v = new THREE.Vector3().crossVectors(along, u).normalize().multiplyScalar(w / 2);
    const at = (p: THREE.Vector3, i: number, j: number) => p.clone().addScaledVector(u, i).addScaledVector(v, j);
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]];
    for (let k = 0; k < 4; k++) this.face(at(a, ...ring[k]), at(b, ...ring[k]), at(a, ...ring[k + 1]), at(b, ...ring[k + 1]), color);
  }

  build(mat: THREE.Material): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
}
