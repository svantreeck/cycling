/** Painted boards beside the road up Emberpeak: one at every bend, and one at every kilometer with how far there is to go. */
import * as THREE from 'three/webgpu';
import { BENDS, KM_BOARDS } from '../../game/emberLoop';
import { climbLeft, routeAt, segmentsOf } from '../../game/routes';
import { downhill } from '../downhill';
import { beam, covered, TIMBER, TIMBER_DARK } from '../gates';
import { gradeColor } from '../guide';
import { Kit, SLAB } from '../kit';
import { boards as planks, picture, write } from '../signs';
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
  k.snowy = (_x, y) => stage.o.snowy(y);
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
    const [side, foot, head] = [b.w / 2, b.up - 0.04, b.up + b.h + 0.04];
    for (const s of [-1, 1]) {
      beam(k, TIMBER, [s * (side - 0.14), -1.4], [s * (side - 0.14), head + 0.12], 0.17, -0.13);
      beam(k, TIMBER_DARK, [s * side, foot], [s * side, head], 0.11, 0.01);
      // a little roof of split shingles
      covered(k, 'shake', '#6b5444', SLAB.clone().scale(b.w + 0.44, 0.05, 0.36).rotateX(s * 0.5), { y: head + 0.17, z: -0.04 + s * 0.145 }, 2.4);
    }
    for (const y of [foot, head]) beam(k, TIMBER_DARK, [-side - 0.05, y], [side + 0.05, y], 0.12, 0.01);
    beam(k, TIMBER_DARK, [-side - 0.24, head + 0.27], [side + 0.24, head + 0.27], 0.08, -0.04);
    covered(k, 'planks', TIMBER, SLAB.clone().scale(b.w, b.h, 0.06), { y: b.up + b.h / 2, z: -0.02 }, 2);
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

/** Painted boards with a line round the edge, and words on them, worn along with the wood. */
export function plate(g: CanvasRenderingContext2D, W: number, H: number, fill: string, edge: string, words: () => void) {
  const wear = planks(g, W, H, 5, fill, W + H);
  g.strokeStyle = edge;
  g.lineWidth = W * 0.022;
  g.strokeRect(W * 0.045, W * 0.045, W * 0.91, H - W * 0.09);
  words();
  wear();
}

export function buildClimbBoards(stage: EmberStage) {
  const { route, terrain } = stage.o;
  const [climb] = segmentsOf(route, 'climb');
  const boards: Board[] = BENDS.map((d, i) => ({
    ...facing(stage, d, downhill(terrain, d) * 8.4, 26),
    w: 1.7,
    h: 1.5,
    // counted down to the top
    draw: (g, W, H) => {
      plate(g, W, H, EMBER, CREAM, () => {
        write(g, 'BEND', W / 2, H * 0.19, H * 0.17, W * 0.8, 800, '#ffd9a8');
        write(g, `${BENDS.length - i}`, W / 2, H * 0.52, H * 0.52, W * 0.8, 900, '#ffffff');
        write(g, `${Math.round(routeAt(route, d).y)} m`, W / 2, H * 0.85, H * 0.16, W * 0.8, 700, '#ffd9a8');
      });
    },
  }));
  for (const { left, d } of KM_BOARDS) {
    const next = (climbLeft(route, climb, d).gainM - climbLeft(route, climb, d + 1000).gainM) / 10;
    boards.push({
      ...facing(stage, d, -6),
      w: 2.7,
      h: 1.6,
      draw: (g, W, H) => {
        plate(g, W, H, CREAM, EMBER, () => {
          write(g, `${left} km`, W / 2, H * 0.3, H * 0.4, W * 0.85, 900, EMBER);
          write(g, 'to the top', W / 2, H * 0.58, H * 0.16, W * 0.85, 700, INK);
          g.fillStyle = gradeColor(next);
          g.fillRect(W * 0.07, H * 0.69, W * 0.86, H * 0.31 - W * 0.07);
          write(g, `next km ${next.toFixed(1)}%`, W / 2, H * 0.805, H * 0.16, W * 0.8, 800, INK);
        });
      },
    });
  }
  putBoards(stage, boards);
}
