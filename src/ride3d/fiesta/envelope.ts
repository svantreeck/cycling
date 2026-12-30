/** A hot-air balloon: its envelope, sewn from gores that bulge between their seams, its basket and its burner. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CONE8, CYL8, cyl, SLAB, type Kit } from '../kit';
import { LINE } from '../camp';
import { picture } from '../signs';

/** the envelope from its mouth to its top: how far out it is and how high over the mouth (m) */
const SIDE: [r: number, y: number][] = [[1.55, 0], [2.7, 1.9], [4.5, 4.6], [6.4, 7.6], [7.6, 10.2], [8.1, 12.6], [7.75, 14.9], [6.5, 16.9], [4.6, 18.3], [2.4, 19.1], [0, 19.35]];
/** the farthest out it is, and how high that is over its mouth (m) */
export const WIDEST = SIDE.reduce((a, b) => (b[0] > a[0] ? b : a));
export const ENVELOPE_M = SIDE[SIDE.length - 1][1];
const GORES = 16;
/** the middle of a gore is so much further out than its seams */
const BULGE = 1.045;

/** the basket: half its width, how high its floor and its rim are, and how high over its foot the burner and the mouth are (m) */
export const BASKET = { half: 0.85, floor: 0.12, rim: 1.02, burner: 2.15, mouth: 3.7 };

/** each is one row of the picture they're all on, half of the way round the balloon: the other half is the same */
export const PATTERNS = ['rainbow', 'dots', 'bike', 'spiral', 'zigzag', 'checks', 'night', 'daisies'] as const;
export type Pattern = (typeof PATTERNS)[number];
/** how long and how high a row is, as it's drawn, and how many pixels each of those is */
const [W, ROW] = [256, 128];
const SHARP = 1.5;
/** gores to a row */
const HALF = GORES / 2;

/** The envelope, its mouth at the origin. */
export function envelope(of: Pattern): THREE.BufferGeometry {
  const row = PATTERNS.indexOf(of);
  const [pos, uv]: number[][] = [[], []];
  const n = GORES * 2;
  // as far along the cloth as it is up the picture
  const long = SIDE.map((p, i) => (i ? Math.hypot(p[0] - SIDE[i - 1][0], p[1] - SIDE[i - 1][1]) : 0));
  const total = long.reduce((a, b) => a + b, 0);
  let along = 0;
  const ups = long.map((x) => (along += x) / total);
  const corner = (i: number, j: number, half: number) => {
    const turn = (i / n) * Math.PI * 2;
    const r = SIDE[j][0] * (i % 2 ? BULGE : 1);
    pos.push(Math.sin(turn) * r, SIDE[j][1], Math.cos(turn) * r);
    // a little in from its neighbors in the picture
    uv.push((i * 2) / n - half, 1 - (row + (2 + (1 - ups[j]) * (ROW - 4)) / ROW) / PATTERNS.length);
  };
  for (let j = 0; j + 1 < SIDE.length; j++)
    for (let i = 0; i < n; i++) {
      const half = Math.floor((i * 2) / n);
      corner(i, j, half);
      corner(i + 1, j, half);
      corner(i + 1, j + 1, half);
      if (!SIDE[j + 1][0]) continue;
      corner(i, j, half);
      corner(i + 1, j + 1, half);
      corner(i, j + 1, half);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

type Pen = CanvasRenderingContext2D;
/** m of cloth to a pixel, along and up, at its widest: what's to look round there has to be so much wider than it's high */
const ROUNDER = 2.05;

function dot(g: Pen, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, r * ROUNDER, r, 0, 0, Math.PI * 2);
  g.fill();
}
/** a band all the way round, from the left edge on: `line` gives its height at each share of a gore */
function wave(g: Pen, y: number, h: number, color: string, line: (u: number) => number) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i <= HALF * 4; i++) g.lineTo((i * W) / HALF / 4, y + line(i / 4));
  for (let i = HALF * 4; i >= 0; i--) g.lineTo((i * W) / HALF / 4, y + h + line(i / 4));
  g.fill();
}

/** its top is at y 0, its mouth at ROW */
const draw: Record<Pattern, (g: Pen) => void> = {
  rainbow(g) {
    const colors = ['#d8372f', '#ee7f2d', '#f4c534', '#57a844', '#2b8fb5', '#3b56a8', '#7d459c', '#c93f79'];
    colors.forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i * W) / HALF, 0, W / HALF, ROW);
    });
  },
  // the best climber's jersey
  dots(g) {
    g.fillStyle = '#f6f2e8';
    g.fillRect(0, 0, W, ROW);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) dot(g, ((i + (j % 2) / 2 + 0.25) * W) / 4, 12 + j * 16.5, 6.4, '#d5352f');
  },
  // and the leader's, with a bike on every side
  bike(g) {
    g.fillStyle = '#f5c62f';
    g.fillRect(0, 0, W, ROW);
    g.fillStyle = '#2c3038';
    g.fillRect(0, 0, W, 9);
    g.fillRect(0, 104, W, 24);
    g.fillStyle = '#f6f2e8';
    g.fillRect(0, 98, W, 5);
    for (const x of [W / 4, (W * 3) / 4]) {
      g.save();
      g.translate(x, 71);
      g.scale(ROUNDER * 0.95, 0.95);
      g.strokeStyle = '#2c3038';
      g.lineWidth = 2.6;
      g.lineJoin = 'round';
      const line = (...p: [number, number][]) => {
        g.beginPath();
        p.forEach(([u, v]) => g.lineTo(u, v));
        g.stroke();
      };
      for (const e of [-1, 1]) {
        g.beginPath();
        g.arc(e * 17, 0, 12, 0, Math.PI * 2);
        g.stroke();
      }
      line([-17, 0], [-9, -19], [11, -19], [-1, 1], [-17, 0]);
      line([-1, 1], [-10, -24]);
      line([-15, -25], [-5, -25]);
      line([17, 0], [10, -25], [17, -26], [19, -21]);
      g.restore();
    }
  },
  spiral(g) {
    const colors = ['#1f8a94', '#f6efdc', '#ee7a3a', '#f6efdc'];
    const wide = W / 4;
    for (let i = -4; i < 4; i++) {
      g.fillStyle = colors[i & 3];
      g.beginPath();
      for (const [x, y] of [[0, 0], [1, 0], [5, ROW], [4, ROW]]) g.lineTo((i + x) * wide, y);
      g.fill();
    }
  },
  zigzag(g) {
    const colors = ['#4b2f73', '#8a3f86', '#d14f73', '#f0793f', '#f7b73c', '#fbe08a', '#f0793f', '#8a3f86'];
    g.fillStyle = colors[0];
    g.fillRect(0, 0, W, ROW);
    colors.forEach((c, i) => wave(g, i * 16 - 2, ROW, c, (u) => Math.abs((u % 2) - 1) * 13));
  },
  checks(g) {
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < HALF; i++) {
        g.fillStyle = (i + j) % 2 ? '#f6f2e8' : j === 3 || j === 4 ? '#d8372f' : '#2f63ae';
        g.fillRect((i * W) / HALF, j * 16, W / HALF, 16);
      }
  },
  // the moon and stars over the hills
  night(g) {
    g.fillStyle = '#283a78';
    g.fillRect(0, 0, W, ROW);
    for (let i = 0; i < 20; i++) dot(g, ((i * 0.618) % 1) * W, 8 + ((i * 0.38) % 1) * 70, 0.9 + (i % 3) * 0.5, '#f7e3a0');
    dot(g, W * 0.4, 48, 15, '#f7d46a');
    dot(g, W * 0.4 + 13, 44, 12.5, '#283a78');
    wave(g, 88, ROW, '#3f7f6a', (u) => Math.sin((u / GORES) * Math.PI * 6) * 6);
    wave(g, 104, ROW, '#77ac58', (u) => Math.cos((u / GORES) * Math.PI * 8) * 5);
  },
  daisies(g) {
    g.fillStyle = '#6aa84f';
    g.fillRect(0, 0, W, ROW);
    g.fillStyle = '#3f7d3c';
    g.fillRect(0, 108, W, 20);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 3; i++) {
        const [x, y, r] = [((i + (j % 2) / 2 + 0.25) * W) / 3, 17 + j * 26, 9];
        for (let p = 0; p < 7; p++) dot(g, x + Math.cos(p * 0.898) * r * 0.68 * ROUNDER, y + Math.sin(p * 0.898) * r * 0.68, r * 0.42, '#fdf9ec');
        dot(g, x, y, r * 0.42, '#f0b62e');
      }
  },
};

/** What's on all of them, with a seam between the gores. */
export const cloths = () =>
  picture(W * SHARP, ROW * PATTERNS.length * SHARP, (g) => {
    g.scale(SHARP, SHARP);
    PATTERNS.forEach((p, i) => {
      g.save();
      g.beginPath();
      g.rect(0, i * ROW, W, ROW);
      g.clip();
      g.translate(0, i * ROW);
      draw[p](g);
      g.fillStyle = 'rgba(40, 30, 40, 0.2)';
      for (let k = 0; k <= HALF; k++) g.fillRect((k * W) / HALF - 0.6, 0, 1.2, ROW);
      g.restore();
    });
  });

const WICKER = '#a9763f';
const [LEATHER, STEEL] = ['#5b3a26', '#c5ccd1'];

/** The basket with its burner, on y = 0. */
export function basket(k: Kit) {
  const { half, floor, rim, burner } = BASKET;
  k.add(BOX, LEATHER, { sx: half * 2, sy: floor, sz: half * 2 });
  for (const e of [-1, 1])
    for (const turned of [false, true]) {
      k.push(0, 0, 0, turned ? Math.PI / 2 : 0);
      // woven in bands, a lighter one by turns
      for (let i = 0; i < 4; i++) k.add(BOX, i % 2 ? '#bd8a50' : WICKER, { y: floor + i * 0.215, z: e * half, sx: half * 2 - 0.02 + (i % 2) * 0.05, sy: 0.215, sz: 0.09 + (i % 2) * 0.04 });
      k.add(CYL8, LEATHER, { x: -half - 0.05, y: rim, z: e * half, rz: -Math.PI / 2, sx: 0.17, sy: half * 2 + 0.1, sz: 0.17 });
      k.pop();
    }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      k.tube(CYL8, LEATHER, V(x * half, rim, z * half), V(x * half * 0.62, burner, z * half * 0.62), 0.09);
      k.add(CYL8, '#d8483a', { x: x * (half - 0.17), y: floor, z: z * (half - 0.17), sx: 0.24, sy: 0.68, sz: 0.24 });
    }
  const top = half * 0.62;
  for (const e of [-1, 1]) {
    k.add(SLAB, STEEL, { y: burner, z: e * top, sx: top * 2 + 0.1, sy: 0.07, sz: 0.07 });
    k.add(SLAB, STEEL, { x: e * top, y: burner, sx: 0.07, sy: 0.07, sz: top * 2 + 0.1 });
    k.add(cyl(8, 0.62), STEEL, { x: e * 0.24, y: burner, sx: 0.32, sy: 0.32, sz: 0.32 });
  }
  k.add(SLAB, STEEL, { y: burner, sx: top * 2, sy: 0.05, sz: 0.09 });
}

/** The ropes from the burner's frame up to the envelope's mouth, whose origin is that of the basket. */
export function ropes(k: Kit) {
  const top = BASKET.half * 0.62;
  for (let i = 0; i < 8; i++) {
    const turn = ((i + 0.5) / 8) * Math.PI * 2;
    const [x, z] = [Math.sin(turn), Math.cos(turn)];
    k.tube(LINE, '#3a3d42', new THREE.Vector3(Math.sign(x) * top, BASKET.burner, Math.sign(z) * top), new THREE.Vector3(x * SIDE[0][0], BASKET.mouth + 0.1, z * SIDE[0][0]), 0.045);
  }
}

/** The flames of its burner, which come up from the origin. */
export function flames(k: Kit) {
  for (const e of [-1, 1]) {
    k.add(BLOB, '#ffd27a', { x: e * 0.24, y: 0.25, sx: 0.34, sy: 0.6, sz: 0.34 });
    k.add(CONE8, '#ffb04a', { x: e * 0.22, y: 0.3, sx: 0.36, sy: 1.7, sz: 0.36 });
  }
}
