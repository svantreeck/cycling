/** Painted boards beside the road up Emberpeak: one at every bend, and one at every kilometer with how far there is to go. */
import * as THREE from 'three';
import { BENDS, KM_BOARDS } from '../../game/emberLoop';
import { climbLeft, routeAt, segmentsOf } from '../../game/routes';
import { downhill } from '../downhill';
import { gradeColor } from '../guide';
import { BOX, Kit, PRISM } from '../kit';
import { picture, TIMBER, write } from '../signs';
import type { EmberStage } from './stage';

export interface Board {
  /** where its posts stand on the ground, and the way it faces: 0 is +z */
  x: number;
  y: number;
  z: number;
  ry: number;
  /** how high the foot of the board is above the ground (m) */
  up: number;
  /** its size (m) */
  w: number;
  h: number;
  /** on a board W wide and H high, in pixels */
  draw: (g: CanvasRenderingContext2D, W: number, H: number) => void;
}

/** every board's foot is this far above the road (m), to be read over the walls and the snowbanks */
const CLEAR_M = 1.9;
/** and at least this far above the ground, where a bank rises beside the road (m) */
const OFF_GROUND_M = 1;
/** pixels to the meter */
const PX = 170;
const CREAM = '#f7eed6';
const EMBER = '#b8452a';
const INK = '#2a2230';

/** Put boards up on posts, all painted on one picture. */
export function putBoards(stage: EmberStage, boards: Board[]) {
  const k = new Kit();
  const cells = boards.map(({ w, h }) => [Math.ceil(w * PX), Math.ceil(h * PX)]);
  const COLS = 4;
  const [cw, ch] = [Math.max(...cells.map((c) => c[0])), Math.max(...cells.map((c) => c[1]))];
  const [W, H] = [cw * Math.min(COLS, boards.length), ch * Math.ceil(boards.length / COLS)];
  const [pos, uv, idx]: number[][] = [[], [], []];
  const map = picture(W, H, (g) =>
    boards.forEach((b, i) => {
      g.save();
      g.translate((i % COLS) * cw, Math.floor(i / COLS) * ch);
      b.draw(g, ...(cells[i] as [number, number]));
      g.restore();
    }),
  );
  stage.keep(map);
  boards.forEach((b, i) => {
    k.push(b.x, b.y, b.z, b.ry);
    for (const s of [-1, 1]) k.add(BOX, TIMBER, { x: s * (b.w / 2 - 0.14), y: -1.4, z: -0.1, sx: 0.16, sy: b.up + b.h + 1.5, sz: 0.16 });
    k.add(BOX, TIMBER, { y: b.up - 0.07, z: -0.05, sx: b.w + 0.16, sy: b.h + 0.14, sz: 0.1 });
    // a little roof
    k.add(PRISM, '#4a372b', { y: b.up + b.h + 0.04, z: 0, sx: b.w + 0.4, sy: 0.24, sz: 0.5 });
    k.pop();
    const [c, s] = [Math.cos(b.ry), Math.sin(b.ry)];
    const [u0, v0] = [((i % COLS) * cw) / W, 1 - (Math.floor(i / COLS) * ch) / H];
    const n = pos.length / 3;
    for (const [a, e] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const [lx, lz] = [(a - 0.5) * b.w, 0.02];
      pos.push(b.x + lx * c + lz * s, b.y + b.up + e * b.h, b.z - lx * s + lz * c);
      uv.push(u0 + (a * cells[i][0]) / W, v0 - ((1 - e) * cells[i][1]) / H);
    }
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  });
  stage.put(k.build(stage.closed));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // never too dark to read
  const faces = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: stage.o.dusk ? 0.42 : 0.35 }));
  stage.put(faces, { casts: false });
}

/** facing riders coming up to it, `l` meters right of the road, and high enough to see over what's beside it */
export function facing(stage: EmberStage, d: number, l: number, lookBack = 14): Pick<Board, 'x' | 'y' | 'z' | 'ry' | 'up'> {
  const { x, z } = stage.side(d, l);
  const p = routeAt(stage.o.route, d - lookBack);
  const y = stage.o.ground(x, z);
  return { x, y, z, ry: Math.atan2(p.dx, p.dz) + Math.PI, up: Math.max(OFF_GROUND_M, routeAt(stage.o.route, d).y + CLEAR_M - y) };
}

const plate = (g: CanvasRenderingContext2D, W: number, H: number, fill: string, edge: string) => {
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  g.fillStyle = fill;
  g.fillRect(W * 0.03, W * 0.03, W * 0.94, H - W * 0.06);
};

export function buildClimbBoards(stage: EmberStage) {
  const { route, terrain } = stage.o;
  const [climb] = segmentsOf(route, 'climb');
  const boards: Board[] = BENDS.map((d, i) => ({
    ...facing(stage, d, downhill(terrain, d) * 8.4, 26),
    w: 1.7,
    h: 1.5,
    // counted down to the top
    draw: (g, W, H) => {
      plate(g, W, H, EMBER, CREAM);
      write(g, 'BEND', W / 2, H * 0.19, H * 0.17, W * 0.8, 800, '#ffd9a8');
      write(g, `${BENDS.length - i}`, W / 2, H * 0.52, H * 0.52, W * 0.8, 900, '#ffffff');
      write(g, `${Math.round(routeAt(route, d).y)} m`, W / 2, H * 0.85, H * 0.16, W * 0.8, 700, '#ffd9a8');
    },
  }));
  for (const { left, d } of KM_BOARDS) {
    const next = (climbLeft(route, climb, d).gainM - climbLeft(route, climb, d + 1000).gainM) / 10;
    boards.push({
      ...facing(stage, d, -6),
      w: 2.7,
      h: 1.6,
      draw: (g, W, H) => {
        plate(g, W, H, CREAM, EMBER);
        write(g, `${left} km`, W / 2, H * 0.3, H * 0.4, W * 0.85, 900, EMBER);
        write(g, 'to the top', W / 2, H * 0.58, H * 0.16, W * 0.85, 700, INK);
        g.fillStyle = gradeColor(next);
        g.fillRect(W * 0.03, H * 0.7, W * 0.94, H * 0.3 - W * 0.03);
        write(g, `next km ${next.toFixed(1)}%`, W / 2, H * 0.83, H * 0.17, W * 0.85, 800, INK);
      },
    });
  }
  putBoards(stage, boards);
}
