/** Bridges that carry the road over water: low stone arches, or timber on piles, plain or lacquered red. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import type { Facing } from './coverings';
import type { Col } from './kit';
import { ARCH_M, type BridgeKind } from './river';
import { thick } from './sunShadow';
import { Sweep } from './sweep';

const stone = (color: string): Facing => ({ of: 'stone', color });
const STONE = stone('#b7ab92');
const STONE_PIER = stone('#aca087');
const STONE_DARK = stone('#7f7664');
const COPING = '#d6ccb4';
const PLAIN = ['#7a5a40', '#86654a', '#6e5039'];
const PLAIN_DARK = '#4d3828';
const LACQUER = ['#b8382c', '#c4402f', '#a83127'];
const LACQUER_DARK = '#5e211b';
const GOLD = '#d9ae4a';

export interface Crossing {
  /** where the road leaves the ground and is back on it, and the middle of the water, by distance along the road */
  span: [number, number];
  over: number;
  kind: BridgeKind;
  /** how far apart the piers of a stone one are, if not ARCH_M */
  archM?: number;
  /** the height of the water */
  waterY: number;
}

/** Where a bridge's piers stand along the road, from one end to the other. */
function rowsOf({ span: [a, b], over, kind, archM = ARCH_M }: Crossing) {
  // on to firm ground at both ends
  const [from, to] = [a - 6, b + 6];
  // an odd number of arches, so that one spans the middle of the river
  const side = Math.max(over - from, to - over);
  const [start, end, n] = kind === 'stone' ? [over - side, over + side, Math.max(1, Math.round(side / archM - 0.5)) * 2 + 1] : [from, to, Math.round((to - from) / 6.5)];
  return Array.from({ length: n + 1 }, (_, i) => start + ((end - start) * i) / n);
}
/** how far right of the middle of the road a timber bridge's piles stand (m) */
const PILES = [-3.5, 0, 3.5];
/** What the water has to go round: where along the road, how far right of its middle, and how wide to each side (m). A pier of stone counts as a few. */
export const piersOf = (c: Crossing) => rowsOf(c).flatMap((d) => (c.kind === 'stone' ? [-5, -2.5, 0, 2.5, 5].map((l) => ({ d, l, wide: 1.2 })) : PILES.map((l) => ({ d, l, wide: 0.45 }))));

export class RoadBridges {
  private masonry = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** its faces are seen from both sides, so their shadows are cast from a little further back, or they'd speckle themselves */

  /** `ground` is the height of the ground as drawn */
  constructor(private o: { route: Route; low: boolean; ground: (x: number, z: number) => number }) {}

  build(crossing: Crossing): THREE.Mesh {
    const t = new Sweep({ at: (d) => routeAt(this.o.route, d) });
    const [rows, { kind, waterY }] = [rowsOf(crossing), crossing];
    if (kind === 'stone') this.stoneBridge(t, rows, waterY);
    else this.timberBridge(t, rows, kind === 'red');
    const m = t.build(this.masonry)!;
    m.traverse((x) => {
      x.castShadow = x.receiveShadow = !this.o.low;
      thick(x);
    });
    return m;
  }

  private roadY(d: number) {
    return routeAt(this.o.route, d).y;
  }

  private groundAt(d: number, l: number) {
    const p = routeAt(this.o.route, d);
    return this.o.ground(p.x - p.dz * l, p.z + p.dx * l);
  }

  /** a block standing on the ground under the road, `half` long and `wide` to each side of `l`, up to `hi` below the road */
  private block(t: Sweep, d: number, l: number, half: number, wide: number, lo: number, hi: number, color: Col | Facing) {
    const c = [[-half, l - wide], [half, l - wide], [half, l + wide], [-half, l + wide], [-half, l - wide]] as const;
    for (let k = 0; k < 4; k++) t.face(t.point(d + c[k][0], c[k][1], lo), t.point(d + c[k + 1][0], c[k + 1][1], lo), t.point(d + c[k][0], c[k][1], hi), t.point(d + c[k + 1][0], c[k + 1][1], hi), color);
    t.face(t.point(d - half, l - wide, hi), t.point(d + half, l - wide, hi), t.point(d - half, l + wide, hi), t.point(d + half, l + wide, hi), color);
  }

  /** Low stone arches from bank to bank. */
  private stoneBridge(t: Sweep, rows: number[], water: number) {
    const W = 4.15;
    const PIER = 1.7;
    const CROWN = 0.95;
    const [n, start, end] = [rows.length - 1, rows[0], rows.at(-1)!];
    for (let i = 0; i < n; i++) {
      const [a, b] = [rows[i], rows[i + 1]];
      const mid = (a + b) / 2;
      const r = (b - a) / 2 - PIER / 2;
      // half an ellipse: as tall as there's room for
      const rise = Math.min(r, Math.max(1.2, this.roadY(mid) - CROWN - water - 0.7));
      const N = 14;
      const curve = (k: number, grow = 0): [number, number] => {
        const an = (k / N) * Math.PI;
        const s = mid - Math.cos(an) * (r + grow);
        return [s, this.roadY(s) - CROWN - rise + Math.sin(an) * (rise + grow)];
      };
      for (let k = 0; k < N; k++) {
        const [[s0, y0], [s1, y1]] = [curve(k), curve(k + 1)];
        for (const g of [-1, 1]) {
          t.face(t.point(s0, g * W, y0), t.point(s1, g * W, y1), t.point(s0, g * W, this.roadY(s0)), t.point(s1, g * W, this.roadY(s1)), STONE);
          // the ring of long stones round the arch
          const [[m0, v0], [m1, v1]] = [curve(k, 0.5), curve(k + 1, 0.5)];
          t.face(t.point(s0, g * (W + 0.08), y0), t.point(s1, g * (W + 0.08), y1), t.point(m0, g * (W + 0.08), v0), t.point(m1, g * (W + 0.08), v1), k % 2 ? COPING : '#c4b99f');
        }
        t.face(t.point(s0, -W, y0), t.point(s1, -W, y1), t.point(s0, W, y0), t.point(s1, W, y1), STONE_DARK);
      }
    }
    for (const [i, d] of rows.entries()) {
      const foot = Math.min(this.groundAt(d, -W), this.groundAt(d, 0), this.groundAt(d, W)) - 1.5;
      this.block(t, d, 0, PIER / 2, W, foot, this.roadY(d) - 0.05, STONE_PIER);
      if (i === 0 || i === n) continue;
      // a pointed cutwater on each side, splitting the stream, with a sloping cap
      const top = Math.max(water + 1.3, this.roadY(d) - 3.1);
      for (const g of [-1, 1]) {
        const [l0, l1] = [g * W, g * (W + 1.5)];
        const q = (s: number, l: number, y: number) => t.point(d + s, l, y);
        for (const e of [-1, 1]) {
          t.face(q(e * (PIER / 2 + 0.15), l0, foot), q(0, l1, foot), q(e * (PIER / 2 + 0.15), l0, top), q(0, l1, top), STONE_PIER);
          t.face(q(e * (PIER / 2 + 0.15), l0, top), q(0, l1, top), q(0, l0, top + 1.1), q(0, l0, top + 1.1), COPING);
        }
      }
    }
    // the parapets, on a string course, with a coping and a pillar at each end
    for (const g of [-1, 1]) {
      const at = (l: number) => g * l;
      t.carry(start, end, [[at(3.4), 0.02], [at(3.72), 0.02]], [STONE_DARK]);
      t.carry(start, end, [[at(W), -0.38], [at(W + 0.14), -0.3], [at(W + 0.14), -0.06], [at(W), 0]], [COPING]);
      t.carry(start, end, [[at(3.72), 0], [at(3.72), 0.72]], [STONE], 3);
      t.carry(start, end, [[at(W), 0], [at(W), 0.72]], [STONE], 3);
      t.carry(start, end, [[at(3.66), 0.7], [at(3.66), 0.88], [at(W + 0.08), 0.88], [at(W + 0.08), 0.7]], [COPING]);
      for (const d of [start, end]) {
        const y = this.roadY(d);
        this.block(t, d, at(3.98), 0.5, 0.42, y - 2.4, y + 1.15, STONE);
        this.block(t, d, at(3.98), 0.6, 0.52, y + 1.15, y + 1.35, COPING);
      }
    }
  }

  /** A low timber bridge on rows of piles, with a railing each side. */
  private timberBridge(t: Sweep, rows: number[], red: boolean) {
    const [WOOD, WOOD_DARK] = red ? [LACQUER, LACQUER_DARK] : [PLAIN, PLAIN_DARK];
    const [n, from, to] = [rows.length - 1, rows[0], rows.at(-1)!];
    // beams under the edges of the road, and a boarded curb
    for (const g of [-1, 1]) {
      const at = (l: number) => g * l;
      t.carry(from, to, [[at(4.05), -0.12], [at(4.05), -0.78], [at(3.6), -0.78], [at(3.6), -0.12]], [WOOD[0], WOOD_DARK, WOOD_DARK]);
      for (let d = from; d < to - 0.4; d += 0.8) t.face(t.point(d, at(3.42), 0.02 + this.roadY(d)), t.point(d + 0.76, at(3.42), 0.02 + this.roadY(d)), t.point(d, at(4.15), 0.02 + this.roadY(d)), t.point(d + 0.76, at(4.15), 0.02 + this.roadY(d)), WOOD[Math.round(d * 7) % 3]);
      t.carry(from, to, [[at(4.15), 0.02], [at(4.15), -0.14]], [WOOD_DARK]);
    }
    t.carry(from, to, [[-3.6, -0.3], [3.6, -0.3]], [WOOD_DARK]);
    for (const [i, d] of rows.entries()) {
      const y = this.roadY(d);
      const feet = PILES.map((l) => this.groundAt(d, l) - 1);
      t.beam(t.point(d, -4.3, y - 0.98), t.point(d, 4.3, y - 0.98), 0.42, WOOD[1]);
      PILES.forEach((l, k) => t.beam(t.point(d, l * 1.04, feet[k]), t.point(d, l, y - 0.8), 0.44, WOOD[(i + k) % 3]));
      // crossed braces where there's height for them
      if (y - Math.max(...feet) > 3) {
        t.beam(t.point(d + 0.25, -3.5, y - 1.2), t.point(d + 0.25, 0, y - 2.7), 0.2, WOOD[2]);
        t.beam(t.point(d + 0.25, 3.5, y - 1.2), t.point(d + 0.25, 0, y - 2.7), 0.2, WOOD[2]);
      }
      for (const g of [-1, 1]) {
        t.beam(t.point(d, g * 4.02, y - 0.7), t.point(d, g * 4.02, y + (red ? 1.3 : 1.12)), 0.24, WOOD[0]);
        // a gilded cap on each post
        if (red) for (const [w, a, b] of [[0.3, 1.3, 1.38], [0.22, 1.38, 1.56], [0.1, 1.56, 1.68]]) t.beam(t.point(d, g * 4.02, y + a), t.point(d, g * 4.02, y + b), w, GOLD);
      }
    }
    for (let i = 0; i < n; i++)
      for (const g of [-1, 1]) {
        const [a, b] = [rows[i], rows[i + 1]];
        const mid = (a + b) / 2;
        const p = (d: number, up: number) => t.point(d, g * 4.02, this.roadY(d) + up);
        t.beam(p(mid, -0.4), p(mid, 1.0), 0.16, WOOD[1]);
        t.beam(p(a, 1.05), p(b, 1.05), 0.18, WOOD[1]);
        t.beam(p(a, 0.55), p(b, 0.55), 0.12, WOOD[2]);
      }
  }

  dispose() {
    this.masonry.dispose();
  }
}
