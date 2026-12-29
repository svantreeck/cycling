/** What's written at the airfield, all of it painted on one sheet: the board by the road, the name on the terminal and along the hangar's roof, and the school's. */
import * as THREE from 'three/webgpu';
import { picture, write } from '../signs';

const TEAL = '#1f6067';
const CREAM = '#f8f1df';
const GOLD = '#f0c04a';

/** the sheet (px), and where on it each sign is: from its left and its top, how wide and how high */
const [W, H] = [1024, 512];
const ON = {
  roof: [0, 0, 1024, 108],
  school: [0, 112, 640, 88],
  name: [0, 204, 640, 68],
  board: [0, 276, 460, 230],
} as const;
export type Sign = keyof typeof ON;

/** Letters over a stripe along the foot and the top of a band. */
function band(g: CanvasRenderingContext2D, [x, y, w, h]: readonly number[], text: string, px: number, back = TEAL) {
  g.fillStyle = back;
  g.fillRect(x, y, w, h);
  g.fillStyle = CREAM;
  for (const at of [0.06, 0.88]) g.fillRect(x, y + h * at, w, h * 0.06);
  write(g, text, x + w / 2, y + h * 0.52, px, w * 0.9, 900, CREAM);
}

/** a plane from above, its nose to the right, `s` px long */
function plane(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  g.fillStyle = color;
  const oval = (dx: number, dy: number, rx: number, ry: number) => {
    g.beginPath();
    g.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    g.fill();
  };
  oval(0, 0, 0.5, 0.065);
  oval(0.12, 0, 0.09, 0.56);
  oval(-0.42, 0, 0.055, 0.2);
  oval(0.5, 0, 0.018, 0.13);
}

function paint(g: CanvasRenderingContext2D) {
  band(g, ON.roof, 'H O L L O W B R O O K', 76);
  band(g, ON.school, 'FLYING SCHOOL', 58, '#b23a2e');
  band(g, ON.name, 'H O L L O W B R O O K', 46);
  const [x, y, w, h] = ON.board;
  g.fillStyle = TEAL;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CREAM;
  g.lineWidth = 5;
  g.strokeRect(x + 11, y + 11, w - 22, h - 22);
  plane(g, x + w / 2, y + 62, 88, GOLD);
  g.fillStyle = GOLD;
  for (const e of [-1, 1]) for (const [dy, long] of [[-9, 74], [0, 92], [9, 74]]) g.fillRect(x + w / 2 + (e < 0 ? -76 - long : 76), y + 60 + dy, long, 3);
  write(g, 'AIRFIELD', x + w / 2, y + 138, 72, w * 0.84, 900, CREAM);
  write(g, 'Round trips  ·  Flying school', x + w / 2, y + 191, 27, w * 0.84, 700, GOLD);
}

/** The material all of them are in: like the boards over the road, they're easy to read in the shade and after dark. */
export function signSheet() {
  const map = picture(W, H, paint);
  return { map, mat: new THREE.MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.4 }) };
}

/** Have a shape whose picture goes from 0 to 1 each way show a sign. */
export function showing(g: THREE.BufferGeometry, sign: Sign) {
  const [x, y, w, h] = ON[sign];
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // half a pixel in, or its neighbor would show along the edges
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 0.5 + uv.getX(i) * (w - 1)) / W, 1 - (y + 0.5 + (1 - uv.getY(i)) * (h - 1)) / H);
  return g;
}
/** the same on a flat board */
export const flatSign = (sign: Sign, w: number, h: number) => showing(new THREE.PlaneGeometry(w, h), sign);
