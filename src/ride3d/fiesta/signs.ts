/** What's written at the balloon festival, all of it painted on one sheet. */
import * as THREE from 'three/webgpu';
import { picture, write } from '../signs';

/** the sheet (px), and where on it each sign is: from its left and its top, how wide and how high */
const [W, H] = [768, 396];
const ON = {
  arch: [0, 0, 768, 110],
  board: [0, 114, 400, 280],
  popcorn: [404, 114, 360, 90],
  lemonade: [404, 208, 360, 90],
  kites: [404, 302, 360, 90],
} as const;
export type Sign = keyof typeof ON;

const [NAVY, CREAM, GOLD, RED] = ['#27407c', '#fbf4e2', '#f6c644', '#b32a24'];

/** a balloon `s` px high, in two colors */
function balloon(g: CanvasRenderingContext2D, x: number, y: number, s: number, a: string, b: string) {
  const r = s * 0.36;
  for (const [wide, color] of [[1, a], [0.62, b], [0.24, a]] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, Math.PI, 0);
    g.lineTo(x, y);
    g.fill();
    g.beginPath();
    g.ellipse(x, y, r * wide, r, 0, Math.PI, 0);
    g.quadraticCurveTo(x + r * wide * 0.8, y + r * 0.7, x + r * 0.2 * wide, y + r * 1.15);
    g.lineTo(x - r * 0.2 * wide, y + r * 1.15);
    g.quadraticCurveTo(x - r * wide * 0.8, y + r * 0.7, x - r * wide, y);
    g.fill();
  }
  g.fillStyle = '#8a5a30';
  g.fillRect(x - r * 0.17, y + r * 1.35, r * 0.34, r * 0.28);
}

function paint(g: CanvasRenderingContext2D) {
  {
    const [x, y, w, h] = ON.arch;
    g.fillStyle = NAVY;
    g.fillRect(x, y, w, h);
    g.fillStyle = GOLD;
    for (const at of [0.05, 0.89]) g.fillRect(x, y + h * at, w, h * 0.06);
    balloon(g, x + 54, y + 46, 82, '#e2453a', CREAM);
    balloon(g, x + w - 54, y + 46, 82, '#2f9fa8', CREAM);
    write(g, 'BALLOON FESTIVAL', x + w / 2, y + h * 0.52, 62, w * 0.72, 900, CREAM);
  }
  {
    const [x, y, w, h] = ON.board;
    // a morning sky over the hills
    const sky = g.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, '#3f7fc0');
    sky.addColorStop(0.45, '#f9deb0');
    g.fillStyle = sky;
    g.fillRect(x, y, w, h);
    g.fillStyle = '#a9cf86';
    g.beginPath();
    g.ellipse(x + w * 0.24, y + h * 1.12, w * 0.5, h * 0.38, 0, Math.PI, 0);
    g.ellipse(x + w * 0.78, y + h * 1.14, w * 0.46, h * 0.34, 0, Math.PI, 0);
    g.fill();
    balloon(g, x + 74, y + 54, 88, '#e2453a', GOLD);
    balloon(g, x + w - 78, y + 60, 96, '#7d459c', CREAM);
    balloon(g, x + w / 2 + 2, y + 44, 60, '#2f9fa8', CREAM);
    write(g, 'WILLOW VALLEY', x + w / 2, y + 139, 44, w * 0.86, 900, NAVY);
    write(g, 'BALLOON', x + w / 2, y + 187, 54, w * 0.86, 900, RED);
    write(g, 'FESTIVAL', x + w / 2, y + 237, 54, w * 0.86, 900, RED);
    g.fillStyle = NAVY;
    for (const [a, b, c, d] of [[0, 0, w, 7], [0, h - 7, w, 7], [0, 0, 7, h], [w - 7, 0, 7, h]]) g.fillRect(x + a, y + b, c, d);
  }
  for (const [what, back, ink] of [['popcorn', '#c8352e', CREAM], ['lemonade', '#f4cf4a', '#3c6b35'], ['kites', '#2f7f9f', CREAM]] as const) {
    const [x, y, w, h] = ON[what];
    g.fillStyle = back;
    g.fillRect(x, y, w, h);
    g.strokeStyle = ink;
    g.lineWidth = 4;
    g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    write(g, what.toUpperCase(), x + w / 2, y + h * 0.53, 56, w * 0.84, 900, ink);
  }
}

/** Like the boards over the road, they're easy to read in the shade and after dark. */
export function signSheet() {
  const map = picture(W, H, paint);
  return { map, mat: new THREE.MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.4 }) };
}

/** a flat board with one of them */
export function flatSign(sign: Sign, w: number, h: number) {
  const [x, y, sw, sh] = ON[sign];
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // half a pixel in, or its neighbor would show along the edges
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 0.5 + uv.getX(i) * (sw - 1)) / W, 1 - (y + 0.5 + (1 - uv.getY(i)) * (sh - 1)) / H);
  return g;
}
