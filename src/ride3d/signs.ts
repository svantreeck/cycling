/**
 * The gates over the road and the milestones beside it.
 *
 * Each kind of gate has a colour and a shape of its own, to be told apart from far off: ink and gold on stone pillars
 * for the start line, ember with a mountain on top for climbs and hills, green and striped for sprints. What they say
 * comes from the route (`gatesFor`).
 */
import * as THREE from 'three';
import { climbStats, elevationAhead, routeAt, type Route } from '../game/routes';
import { SEGMENT_KINDS, type Segment } from '../game/segments';
import { gradeColor } from './guide';
import { BOX, CONE4, CYL8, Kit, ROCK, WHEEL, type Col } from './kit';
import type { Terrain } from './terrain';

export type GateKind = 'lap' | 'climb' | 'summit' | 'sprint' | 'finish';

export interface Gate {
  kind: GateKind;
  /** where it stands along the loop (m) */
  d: number;
  title: string;
  sub: string;
  /** the climb whose shape is drawn on it */
  profile?: Segment;
}

/** Every gate on a route: the start line, and both ends of each climb and sprint. */
export function gatesFor(r: Route): Gate[] {
  return [
    { kind: 'lap', d: 0, title: r.name, sub: r.region },
    ...r.segments.flatMap((s): Gate[] => {
      const lengthM = s.endM - s.startM;
      if (!SEGMENT_KINDS[s.kind].uphill)
        return [
          { kind: 'sprint', d: s.startM, title: 'Sprint', sub: `${s.name} · ${lengthM} m` },
          { kind: 'finish', d: s.endM, title: 'Finish', sub: s.name },
        ];
      const far = lengthM < 1000 ? `${lengthM} m` : `${(lengthM / 1000).toFixed(1)} km`;
      return [
        { kind: 'climb', d: s.startM, title: s.name, sub: `${far} at ${climbStats(r, s).avgGrade.toFixed(1)}%`, profile: s },
        { kind: 'summit', d: s.endM, title: s.kind === 'climb' ? 'Summit' : 'Top', sub: `${s.name} · ${Math.round(routeAt(r, s.endM).y)} m` },
      ];
    }),
  ];
}

/** the lowest any part of a gate hangs over the road (m) */
export const HEADROOM_M = 4.4;
/** the posts stand this far from the middle of the road, and nobody stands closer to one than this (m) */
export const POST_M = 4.65;
export const POST_CLEAR_M = 1.1;

export const TIMBER = '#6b4a30';
const TIMBER_DARK = '#4e3522';
const STONE = ['#9a958b', '#87827a', '#aaa498'];
const GOLD = '#f2c14e';
const SNOW = '#eef4ff';
const INK = '#1d2244';
const WHITE = '#f6f2e6';
const BLACK = '#1b1b20';

const STYLE: Record<GateKind, { board: string; trim: string; title: string; sub: string; flags: string }> = {
  lap: { board: INK, trim: GOLD, title: '#ffd866', sub: WHITE, flags: GOLD },
  climb: { board: '#b8452a', trim: WHITE, title: '#ffffff', sub: '#ffe3b8', flags: '#ff7043' },
  summit: { board: '#b8452a', trim: GOLD, title: '#ffffff', sub: '#ffe08a', flags: '#ff7043' },
  sprint: { board: '#17764a', trim: WHITE, title: '#ffffff', sub: '#d9ffe4', flags: '#43d17a' },
  finish: { board: BLACK, trim: WHITE, title: '#ffffff', sub: '#a6f2c3', flags: '#43d17a' },
};

/** the board: half its width, its foot, and how high its ends and its middle reach (m) */
const BOARD = { half: 4.15, y0: HEADROOM_M + 0.1, ends: 6.15 };
const MIDDLE: Record<GateKind, number> = { lap: 6.75, climb: 6.15, summit: 6.55, sprint: 6.15, finish: 6.15 };
/** texture pixels to the metre */
const PX = 200;
const FONT = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** A board's outline: square, or rising to the middle, in a bow for the start line and to a point for a summit. */
function outline(kind: GateKind, grow = 0) {
  const { half, y0, ends } = BOARD;
  const [w, lo, hi, mid] = [half + grow, y0 - grow, ends + grow, MIDDLE[kind] + grow];
  const s = new THREE.Shape().moveTo(-w, lo).lineTo(w, lo).lineTo(w, hi);
  if (kind === 'lap') for (let i = 1; i < 12; i++) s.lineTo(w - (2 * w * i) / 12, hi + (mid - hi) * Math.sin((Math.PI * i) / 12));
  else if (mid > hi) s.lineTo(1.7, hi).lineTo(0, mid).lineTo(-1.7, hi);
  return s.lineTo(-w, hi).closePath();
}

const slab = (s: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });

/** A flat face cut to a shape, with the picture laid over the rectangle it's drawn in. */
function face(s: THREE.Shape, x0: number, y0: number, w: number, h: number) {
  const g = new THREE.ShapeGeometry(s);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / w, (p.getY(i) - y0) / h);
  return g;
}

export function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // read at a slant, and from far off
  tex.anisotropy = 8;
  return tex;
}

/** Write a line as big as `px`, or smaller if it wouldn't fit in `w`. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, w: number, weight: number, color: string) {
  g.font = `${weight} ${px}px ${FONT}`;
  const wide = g.measureText(text).width;
  if (wide > w) g.font = `${weight} ${(px * w) / wide}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

/** Planks, the words, and what's drawn beside them, on a board `top` metres high. */
function paint(g: CanvasRenderingContext2D, gate: Gate, r: Route, top: number) {
  const st = STYLE[gate.kind];
  const [W, H] = [BOARD.half * 2 * PX, top * PX];
  // the part all boards have, below the bow or the point
  const h = (BOARD.ends - BOARD.y0) * PX;
  const y0 = H - h;
  g.fillStyle = st.board;
  g.fillRect(0, 0, W, H);
  // planks: each a little lighter or darker, with a dark line between
  const n = Math.round(top / 0.42);
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
    g.fillRect(0, (H * i) / n, W, H / n);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(0, (H * i) / n, W, 3);
  }
  let [mid, room] = [W / 2, W * 0.86];
  const [y, step] = [y0 + h * 0.14, h * 0.72];
  if (gate.profile) {
    // the climb itself, on parchment, coloured by how steep it is
    const [x, w] = [W * 0.66, W * 0.305];
    [mid, room] = [W * 0.34, W * 0.58];
    g.fillStyle = '#f3e6c4';
    g.fillRect(x, y, w, step);
    const { startM, endM } = gate.profile;
    const pts = elevationAhead(r, startM, endM - startM, 33);
    const lo = Math.min(...pts.map((p) => p.y));
    const hi = Math.max(...pts.map((p) => p.y));
    const at = (i: number) => [x + w * (0.06 + (0.88 * i) / 32), y + step * (0.86 - (0.7 * (pts[i].y - lo)) / (hi - lo))];
    for (let i = 0; i < 32; i++) {
      const [[a, b], [c, d]] = [at(i), at(i + 1)];
      g.fillStyle = gradeColor(((pts[i + 1].y - pts[i].y) / (pts[i + 1].d - pts[i].d)) * 100);
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c + 1, d);
      g.lineTo(c + 1, y + step * 0.92);
      g.lineTo(a, y + step * 0.92);
      g.fill();
    }
    g.strokeStyle = TIMBER_DARK;
    g.lineWidth = 9;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    pts.forEach((_, i) => g.lineTo(...(at(i) as [number, number])));
    g.stroke();
  } else if (gate.kind === 'sprint') {
    // chevrons pointing in from both ends, brighter towards the middle
    room = W * 0.46;
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = W / 2 + side * W * (0.44 - i * 0.062);
        const w = side * W * 0.036;
        g.fillStyle = ['#2f9c63', '#58cf88', '#ffe066'][i];
        g.beginPath();
        for (const [u, v] of [[1, 0], [0, 0], [-1, 0.5], [0, 1], [1, 1], [0, 0.5]]) g.lineTo(x + u * w, y + v * step);
        g.fill();
      }
  } else if (gate.kind === 'finish') {
    room = W * 0.5;
    const sq = h / 5;
    for (let i = 0; i * sq < W; i++)
      for (let j = 0; j < 5; j++) {
        const x = i * sq;
        if ((i + j) % 2 || (x + sq > W * 0.2 && x < W * 0.8)) continue;
        g.fillStyle = WHITE;
        g.fillRect(x, y0 + j * sq, sq, sq);
      }
  }
  // the words fill the bow of the start line's board too
  const lift = (y0 / 2) * (gate.kind === 'lap' ? 0.9 : 0.55);
  write(g, gate.title.toUpperCase(), mid, y0 + h * 0.4 - lift, h * 0.46, room, 900, st.title);
  write(g, gate.sub, mid, y0 + h * 0.77 - lift * 0.4, h * 0.235, room, 700, st.sub);
}

/** a lightning bolt, 1 m tall */
const BOLT = slab(
  new THREE.Shape([[0.12, 1], [-0.3, 0.42], [-0.04, 0.42], [-0.14, 0], [0.32, 0.6], [0.05, 0.6], [0.3, 1]].map(([x, y]) => new THREE.Vector2(x, y))),
  0.14,
);
/** a pennant flying to the right from its pole */
const PENNANT = slab(new THREE.Shape([[0, 0], [0, 0.62], [1.15, 0.31]].map(([x, y]) => new THREE.Vector2(x, y))), 0.03);

/** The posts, the frame and what stands on top. x is to the rider's right, and z towards them. */
function build(k: Kit, kind: GateKind, snowy: boolean) {
  const st = STYLE[kind];
  const stone = kind === 'lap';
  const beam = 6.3;
  for (const s of [-1, 1]) {
    const x = s * POST_M;
    // rough footings, deep enough for the ground to fall away
    k.add(BOX, STONE[1], { x, y: -1.4, sx: 0.86, sy: 1.75, sz: 0.86 });
    k.add(ROCK, STONE[0], { x: x + s * 0.34, y: 0.16, z: 0.34, sx: 0.7, sy: 0.6, sz: 0.6, ry: 0.6 });
    k.add(ROCK, STONE[2], { x: x + s * 0.1, y: 0.14, z: -0.42, sx: 0.65, sy: 0.5, sz: 0.55, ry: 1.9 });
    let top = 6.75;
    if (stone) {
      // courses of stone, and a gold roof
      top = 6.5;
      for (let i = 0; i < 9; i++) k.add(BOX, STONE[(i * 2 + (s > 0 ? 1 : 0)) % 3], { x, y: 0.35 + i * 0.66, sx: i % 2 ? 0.7 : 0.76, sy: 0.66, sz: i % 2 ? 0.7 : 0.76 });
      k.add(BOX, STONE[2], { x, y: 6.29, sx: 0.96, sy: 0.21, sz: 0.96 });
      k.add(CONE4, GOLD, { x, y: top, sx: 0.92, sy: 0.8, sz: 0.92 });
    } else {
      k.add(BOX, TIMBER, { x, y: 0.2, sx: 0.36, sy: top - 0.2, sz: 0.36 });
      k.add(CONE4, st.trim, { x, y: top, sx: 0.48, sy: 0.32, sz: 0.48 });
      // painted bands up a sprint's posts, and one round a climb's
      const bands = kind === 'climb' || kind === 'summit' ? [st.board] : [st.board, WHITE, st.board, WHITE, st.board];
      bands.forEach((c, i) => k.add(BOX, c, { x, y: 1.2 + i * 0.42, sx: 0.4, sy: 0.42, sz: 0.4 }));
      // braces, up to the foot of the board
      k.tube(BOX, TIMBER_DARK, new THREE.Vector3(x, 3.5, 0), new THREE.Vector3(x - s * 0.95, BOARD.y0 + 0.05, 0), 0.18);
      k.add(BOX, TIMBER, { x: x + s * 0.28, y: beam, sx: 0.5, sy: 0.24, sz: 0.24 });
    }
    // a flag on each
    k.add(CYL8, TIMBER_DARK, { x, y: top + 0.2, sx: 0.07, sy: 1.75, sz: 0.07 });
    k.add(PENNANT, st.flags, { x, y: top + 1.28, z: -0.015, ry: 0.25 });
    if (snowy) k.add(BOX, SNOW, { x: x + s * 0.28, y: beam + 0.24, sx: 0.5, sy: 0.09, sz: 0.3 });
  }
  // the board, in a frame
  k.push(0, 0, -0.1);
  k.add(slab(outline(kind, 0.09), 0.16), st.trim);
  k.add(slab(outline(kind), 0.2), st.board);
  k.pop();
  if (!stone) k.add(BOX, TIMBER, { y: BOARD.y0 - 0.02, z: -0.22, sx: POST_M * 2, sy: 0.22, sz: 0.2 });
  if (!stone) k.add(BOX, TIMBER, { y: BOARD.ends - 0.3, z: -0.22, sx: POST_M * 2, sy: 0.22, sz: 0.2 });

  const top = MIDDLE[kind] + 0.09;
  if (stone) {
    // a golden wheel
    k.add(WHEEL, GOLD, { y: top + 0.62, sx: 1.9, sy: 1.9, sz: 2.4 });
    for (let i = 0; i < 4; i++) k.add(BOX, GOLD, { y: top + 0.62, rz: (i * Math.PI) / 4, sx: 0.05, sy: 0.62, sz: 0.05 });
    for (let i = 0; i < 4; i++) k.add(BOX, GOLD, { y: top + 0.62, rz: Math.PI + (i * Math.PI) / 4, sx: 0.05, sy: 0.62, sz: 0.05 });
    k.add(ROCK, GOLD, { y: top + 0.62, sx: 0.24, sy: 0.24, sz: 0.24 });
  } else if (kind === 'sprint' || kind === 'finish') {
    k.add(BOLT, '#ffd23f', { y: top - 0.05, z: -0.07, sx: 1.25, sy: 1.25 });
  } else {
    // mountains with snow on: a range at the foot of a climb, one tall peak at the top
    const peaks = kind === 'climb' ? [[-0.85, 0.7, 1.1], [0.05, 1.15, 1.5], [0.95, 0.8, 1.2]] : [[0, 1.3, 1.5]];
    for (const [x, h, w] of peaks) {
      const y = kind === 'summit' ? top - 0.5 : top;
      const at = 0.62;
      k.add(CONE4, '#6d7486', { x, y, z: -0.02, sx: w, sy: h, sz: 0.5 });
      // the snow is the tip of a peak a touch bigger
      k.add(CONE4, SNOW, { x, y: y + h * at, z: -0.02, sx: w * (1 - at) * 1.14, sy: h * (1 - at) * 1.1, sz: 0.5 * (1 - at) * 1.3 });
    }
  }
  if (snowy) for (const s of [-1, 1]) k.add(BOX, SNOW, { x: s * 2.95, y: BOARD.ends + 0.09, sx: 2.5, sy: 0.1, sz: 0.3 });
}

export interface SignsOpts {
  route: Route;
  terrain: Terrain;
  dusk: boolean;
  low: boolean;
  /** does snow lie at this height? */
  snowy: (y: number) => boolean;
}

export class Signs {
  readonly group = new THREE.Group();
  private textures: THREE.Texture[] = [];
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  constructor(private o: SignsOpts) {
    for (const g of gatesFor(o.route)) this.gate(g);
    this.milestones();
  }

  /** Painted, but never too dark to read: you mostly come to them from the side the sun isn't on. */
  private painted(map: THREE.Texture) {
    this.textures.push(map);
    return new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: this.o.dusk ? 0.4 : 0.45 });
  }

  private gate(gate: Gate) {
    const { route: r, low, snowy } = this.o;
    const p = routeAt(r, gate.d);
    const g = new THREE.Group();
    const k = new Kit();
    build(k, gate.kind, snowy(p.y));
    const frame = k.build(this.solid)!;
    frame.castShadow = frame.receiveShadow = !low;
    const high = MIDDLE[gate.kind] - BOARD.y0;
    const map = picture(BOARD.half * 2 * PX, high * PX, (c) => paint(c, gate, r, high));
    const board = new THREE.Mesh(face(outline(gate.kind), -BOARD.half, BOARD.y0, BOARD.half * 2, high), this.painted(map));
    board.position.z = 0.115;
    g.add(frame, board);
    g.position.set(p.x, p.y, p.z);
    // it faces the riders coming up to it
    g.rotation.y = Math.atan2(p.dx, p.dz) + Math.PI;
    this.group.add(g);
  }

  /** A round-topped stone at every kilometre, all in one mesh, with their numbers side by side in one picture. */
  private milestones() {
    const { route: r, low } = this.o;
    const n = Math.ceil(r.lengthM / 1000) - 1;
    if (n < 1) return;
    const [w, h] = [0.6, 1];
    const round = (grow: number, foot: number) => {
      const s = new THREE.Shape().moveTo(-w / 2 - grow, foot).lineTo(w / 2 + grow, foot);
      s.absarc(0, h - w / 2, w / 2 + grow, 0, Math.PI, false);
      return s.closePath();
    };
    const body = slab(round(0.05, -0.8), 0.24).translate(0, 0, -0.24);
    const k = new Kit();
    const faces = new Kit();
    const uvs: number[] = [];
    const flat = face(round(0, 0), -w / 2, 0, w, h).toNonIndexed();
    const uv = flat.getAttribute('uv');
    for (let km = 1; km <= n; km++) {
      const p = routeAt(r, km * 1000);
      const l = 4.6;
      const ry = Math.atan2(p.dx, p.dz) + Math.PI;
      for (const [kit, geo, color, out] of [[k, body, STONE[1], 0], [faces, flat, '#ffffff', 0.01]] as [Kit, THREE.BufferGeometry, Col, number][]) {
        kit.push(p.x - p.dz * l, p.y, p.z + p.dx * l, ry);
        kit.add(geo, color, { z: out });
        kit.pop();
      }
      for (let i = 0; i < uv.count; i++) uvs.push((km - 1 + uv.getX(i)) / n, uv.getY(i));
    }
    const stones = k.build(this.solid)!;
    stones.castShadow = !low;
    const [cw, ch] = [120, 200];
    const map = picture(cw * n, ch, (g) => {
      g.fillStyle = '#ece6d6';
      g.fillRect(0, 0, cw * n, ch);
      for (let i = 0; i < n; i++) {
        const x = cw * (i + 0.5);
        write(g, `${i + 1}`, x, ch * 0.42, 92, cw * 0.8, 900, INK);
        write(g, 'km', x, ch * 0.76, 40, cw * 0.8, 700, '#b8452a');
      }
    });
    const numbers = faces.build(this.painted(map))!;
    numbers.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.group.add(stones, numbers);
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
  }
}
