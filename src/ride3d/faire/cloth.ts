/** Flags, pennants, banners and bunting: all of a place's in one shape, that the wind moves (wind.ts). */
import * as THREE from 'three/webgpu';
import { cyl, SLAB, type Kit } from '../kit';
import { extend } from '../shaders';
import { attribute, Fn, positionLocal, sin, type Val } from '../tsl';
import { clockNode, type Clock } from '../water';
import { DOWNWIND, gustAt } from '../wind';
import { ARMS, onFlag, onSquare, PAINTS, plainUv, type Arms, type Paint } from './heraldry';

const BAR = cyl(6);
/** a flag has a wave along it about this many times as long as it is, and it goes by so many of its points a second (rad/s) */
const FLAG = { waves: 0.95, pieces: 10, beat: 5.6 };
const HUNG = { pieces: 8, beat: 1.9 };

/** a flag of these arms, or plain ones in two colors: over and under */
const paintsOf = (c: Arms | readonly [Paint, Paint]) => (typeof c === 'string' ? ([ARMS[c].on, ARMS[c].with] as const) : c);

export class Cloth {
  private pos: number[] = [];
  private uv: number[] = [];
  /** how far each corner is moved, along x and z, and how far it sinks between gusts (m), and how far along the wave it is */
  private sway: number[] = [];
  private beat: number[] = [];
  private of: number[] = [];
  private seed = 0;

  /** so that no two of them go together */
  private next() {
    return (this.seed += 2.4);
  }

  private corner({ x, y, z }: THREE.Vector3, uv: readonly number[], sway: [number, number, number, number], beat: number) {
    this.pos.push(x, y, z);
    this.uv.push(uv[0], uv[1]);
    this.sway.push(...sway);
    this.beat.push(beat);
    return this.pos.length / 3 - 1;
  }

  /** A strip that streams from a staff at `top`, `long` m with the wind: how high it is and how far that's below the top, for each share of its length, and what's on it. */
  private stream(top: THREE.Vector3, long: number, rows: number, at: (u: number, v: number) => { down: number; uv: readonly number[] }) {
    const [dx, dz] = DOWNWIND;
    const from = this.next();
    const { waves, pieces, beat } = FLAG;
    const ring: number[] = [];
    for (let i = 0; i <= pieces; i++)
      for (let j = 0; j <= rows; j++) {
        const u = i / pieces;
        const { down, uv } = at(u, j / rows);
        const p = new THREE.Vector3(top.x + dx * u * long * 0.96, top.y - down - 0.07 * long * u * u, top.z + dz * u * long * 0.96);
        const wide = 0.105 * long * Math.sqrt(u) * u ** 0.4;
        ring.push(this.corner(p, uv, [-dz * wide, dx * wide, 0.34 * long * u * u, from + (u * Math.PI * 2) / waves + (j / rows) * 0.5], beat * (4.4 / (long + 2))));
      }
    for (let i = 0; i < pieces; i++)
      for (let j = 0; j < rows; j++) {
        const a = i * (rows + 1) + j;
        const b = a + rows + 1;
        this.of.push(ring[a], ring[b], ring[a + 1], ring[a + 1], ring[b], ring[b + 1]);
      }
  }

  /** A flag with arms on it, half as long again as it's high. */
  flag(top: THREE.Vector3, long: number, high: number, arms: Arms) {
    // the arms can be read from either side, but only the right way round from one
    this.stream(top, long, 2, (u, v) => ({ down: v * high, uv: onFlag(arms, u, 1 - v) }));
  }

  /** A pennant that ends in a point, in two colors. */
  pennant(top: THREE.Vector3, long: number, high: number, colors: readonly [Paint, Paint]) {
    colors.forEach((c, half) => {
      this.seed -= half ? 2.4 : 0;
      this.stream(top, long, 1, (u, v) => ({ down: high * (0.5 + (half + v - 1) * 0.5 * (1 - u * 0.97)), uv: plainUv(c) }));
    });
  }

  /** A banner that hangs from a bar at the kit's origin, facing +z: arms on a square at its top, and plain below that, to a split end. The bar goes in the kit. */
  banner(k: Kit, wide: number, high: number, arms: Arms) {
    k.add(BAR, '#6a4a34', { x: -wide / 2 - 0.2, z: 0.12, rz: -Math.PI / 2, sx: 0.12, sy: wide + 0.4, sz: 0.12 });
    for (const e of [-1, 1]) k.add(SLAB, '#d9ac3f', { x: e * (wide / 2 + 0.24), z: 0.12, sx: 0.2, sy: 0.2, sz: 0.2 });
    const out = new THREE.Vector3(0, 0, 1).transformDirection(k.frame);
    const from = this.next();
    const [on, trim] = paintsOf(arms);
    const rows = HUNG.pieces;
    const square = Math.max(1, Math.round((wide / high) * rows));
    const edge = wide * 0.1;
    const point = (x: number, y: number) => {
      const t = -y / high;
      const far = 0.055 * high * t;
      const p = k.point(x, y, 0.14 + far * 0.8);
      return { p, sway: [out.x * far, out.z * far, 0, from + t * 3.4 + (x / wide) * 0.7] as [number, number, number, number] };
    };
    const quad = (x0: number, x1: number, y0: number, y1: number, uv: (x: number, y: number) => readonly number[], cut0 = 0, cut1 = 0) => {
      const c = [[x0, y1 + cut0], [x1, y1 + cut1], [x1, y0], [x0, y0]].map(([x, y]) => {
        const { p, sway } = point(x, y);
        return this.corner(p, uv(x, y), sway, HUNG.beat);
      });
      this.of.push(c[0], c[1], c[2], c[0], c[2], c[3]);
    };
    const half = wide / 2;
    for (let i = 0; i < rows; i++) {
      const [y0, y1] = [(-i * high) / rows, (-(i + 1) * high) / rows];
      const last = i === rows - 1;
      if (i < square) {
        const top = (square * high) / rows;
        for (const [a, b] of [[-half, 0], [0, half]]) quad(a, b, y0, y1, (x, y) => onSquare(arms, x / wide + 0.5, 1 + y / top));
        continue;
      }
      const cut = last ? (high / rows) * 0.9 : 0;
      for (const [a, b, c, up0, up1] of [[-half, -half + edge, trim, 0, cut * 0.2], [-half + edge, 0, on, cut * 0.2, cut], [0, half - edge, on, cut, cut * 0.2], [half - edge, half, trim, cut * 0.2, 0]] as const) quad(a, b, y0, y1, () => plainUv(c), up0, up1);
    }
  }

  /** Small flags along a line that sags between two spots. */
  bunting(a: THREE.Vector3, b: THREE.Vector3, sag: number, colors: readonly Paint[], every = 0.75) {
    const long = a.distanceTo(b);
    const n = Math.max(2, Math.round(long / every));
    const at = (t: number) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -4 * sag * t * (1 - t), 0));
    const [nx, nz] = [-(b.z - a.z) / long, (b.x - a.x) / long];
    const from = this.next();
    for (let i = 0; i < n; i++) {
      const uv = plainUv(colors[i % colors.length]);
      const [p, q] = [at((i + 0.12) / n), at((i + 0.88) / n)];
      const tip = p.clone().add(q).multiplyScalar(0.5).add(new THREE.Vector3(nx * 0.08, -every * 0.95, nz * 0.08));
      const still: [number, number, number, number] = [0, 0, 0, 0];
      this.of.push(this.corner(p, uv, still, 3), this.corner(tip, uv, [nx * 0.2, nz * 0.2, 0, from + i * 0.55], 3), this.corner(q, uv, still, 3));
    }
  }

  /** All of it, in the world's own coordinates. Null if there's none. */
  build(map: THREE.Texture, clock: Clock, dusk: boolean): THREE.Mesh | null {
    if (!this.of.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['uv', this.uv, 2], ['sway', this.sway, 4], ['beat', this.beat, 1]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    g.setIndex(this.of);
    g.computeBoundingSphere();
    // the light comes through it
    const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, flatShading: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: dusk ? 0.34 : 0.2 });
    return new THREE.Mesh(g, extend(mat, 'cloth', { placed: flying(clockNode(clock)) }));
  }
}
/** the colors for bunting and small tents */
export const MERRY: readonly Paint[] = ['red', 'gold', 'blue', 'white', 'green'];
export const colorOfPaint = (p: Paint) => PAINTS[p];

/** where each corner of it is, as a wave goes along it, higher in a gust: what streams sinks a little after that */
const flying = (time: Val): Val =>
  Fn(() => {
    const p = positionLocal.toVar();
    const sway = attribute('sway', 'vec4');
    const gust = gustAt(p.xz, time);
    const at = sway.w.sub(time.mul(attribute('beat', 'float')));
    const wave = sin(at).mul(0.72).add(sin(at.mul(1.7).add(1.3)).mul(0.28));
    p.xz.addAssign(sway.xy.mul(wave.mul(gust.mul(0.55).add(0.45))));
    p.y.subAssign(sway.z.mul(gust.oneMinus()));
    return p;
  })();
