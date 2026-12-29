/** What's painted on the places by the road, on one sheet for each land: names, signs, a flag, and the names of dogs. */
import * as THREE from 'three/webgpu';
import { cyclist, ear } from '../elevator';
import { boards, picture, raised, write } from '../signs';

type Pen = CanvasRenderingContext2D;
type Spot = readonly [x: number, y: number, w: number, h: number];
interface Sheet {
  w: number;
  h: number;
  /** where on it each is (px) */
  on: Record<string, Spot>;
  /** paints each, in a spot so wide and high */
  draw: Record<string, (g: Pen, w: number, h: number) => void>;
}

const [CREAM, GREEN, RED, INK, CORN] = ['#fbf3dc', '#2f6b4a', '#a8392c', '#2b2a2c', '#e8b83c'];

const fill = (g: Pen, color: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};
const shape = (g: Pen, color: string, ...at: [number, number][]) => {
  g.fillStyle = color;
  g.beginPath();
  at.forEach(([x, y]) => g.lineTo(x, y));
  g.fill();
};
const disc = (g: Pen, color: string, x: number, y: number, r: number) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
/** a line round the inside of a board */
const rim = (g: Pen, color: string, w: number, h: number, wide: number) => {
  g.strokeStyle = color;
  g.lineWidth = wide;
  g.strokeRect(wide * 1.8, wide * 1.8, w - wide * 3.6, h - wide * 3.6);
};

/** a block of a quilt, as farmers paint them on their barns: a star of eight points in its colors, on a square of another */
function quilt(g: Pen, s: number, [back, point, half, middle]: string[]) {
  const q = s / 4;
  fill(g, back, 0, 0, s, s);
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(s / 2, s / 2);
    g.rotate((i * Math.PI) / 2);
    // two points on each side, and a corner
    shape(g, point, [-q, -q], [-q, -q * 1.92], [0, -q]);
    shape(g, half, [q, -q], [q, -q * 1.92], [0, -q]);
    shape(g, half, [-q, -q], [0, -q], [0, 0]);
    shape(g, point, [0, -q], [q, -q], [0, 0]);
    shape(g, middle, [-q * 1.92, -q * 1.92], [-q * 1.1, -q * 1.92], [-q * 1.92, -q * 1.1]);
    g.restore();
  }
  shape(g, middle, [s / 2, s / 2 - q * 0.52], [s / 2 + q * 0.52, s / 2], [s / 2, s / 2 + q * 0.52], [s / 2 - q * 0.52, s / 2]);
  rim(g, CREAM, s, s, 5);
}

export const HOLLOW: Sheet = {
  w: 1024,
  h: 512,
  on: {
    tank: [0, 0, 1024, 132],
    stand: [0, 136, 480, 120],
    corn: [484, 136, 266, 120],
    pies: [754, 136, 266, 120],
    school: [0, 260, 480, 84],
    bus: [484, 260, 536, 52],
    works: [484, 316, 266, 84],
    vane: [754, 316, 266, 84],
    star: [0, 348, 160, 160],
    rose: [164, 348, 160, 160],
    barn: [328, 404, 420, 60],
    flag: [752, 404, 160, 84],
  },
  draw: {
    tank(g, w, h) {
      fill(g, '#2a6a9c', 0, 0, w, h);
      for (const y of [h * 0.06, h * 0.88]) fill(g, CREAM, 0, y, w, h * 0.06);
      for (const u of [0.25, 0.75]) write(g, 'HOLLOWBROOK', w * u, h * 0.51, h * 0.62, w * 0.315, 900, CREAM);
      for (const u of [0.018, 0.982]) ear(g, w * u, h * 0.82, h * 0.62, u < 0.5 ? 0.25 : -0.25);
      cyclist(g, w * 0.5, h * 0.8, h * 0.115);
    },
    stand(g, w, h) {
      const wear = boards(g, w, h, 3, GREEN, 12);
      rim(g, CORN, w, h, 5);
      raised(g, 'FARM STAND', w / 2, h * 0.53, h * 0.58, w * 0.7, 900, '#fff6dc');
      for (const e of [-1, 1]) ear(g, w / 2 + e * w * 0.425, h * 0.86, h * 0.74, e * 0.2);
      wear();
    },
    corn(g, w, h) {
      const wear = boards(g, w, h, 3, '#e9b93a', 31);
      write(g, 'SWEET CORN', w * 0.5, h * 0.38, h * 0.36, w * 0.86, 900, '#2f5a34');
      write(g, 'picked today', w * 0.5, h * 0.72, h * 0.22, w * 0.8, 700, '#7a3a22');
      wear();
    },
    pies(g, w, h) {
      const wear = boards(g, w, h, 3, '#f0e7d2', 47);
      write(g, 'PIES', w * 0.27, h * 0.36, h * 0.4, w * 0.42, 900, RED);
      write(g, 'HONEY', w * 0.67, h * 0.68, h * 0.36, w * 0.56, 900, '#b9741f');
      write(g, '&', w * 0.62, h * 0.32, h * 0.32, w * 0.2, 800, INK);
      wear();
    },
    school(g, w, h) {
      fill(g, CREAM, 0, 0, w, h);
      rim(g, RED, w, h, 4);
      write(g, 'HOLLOWBROOK SCHOOL', w / 2, h * 0.42, h * 0.42, w * 0.88, 900, INK);
      write(g, '1908', w / 2, h * 0.77, h * 0.2, w * 0.3, 700, RED);
    },
    bus(g, w, h) {
      fill(g, '#f0ad1e', 0, 0, w, h);
      write(g, 'HOLLOWBROOK SCHOOLS', w / 2, h * 0.54, h * 0.72, w * 0.94, 900, '#26272b');
    },
    works(g, w, h) {
      fill(g, GREEN, 0, 0, w, h);
      rim(g, CREAM, w, h, 3);
      write(g, 'WATER WORKS', w / 2, h * 0.42, h * 0.36, w * 0.84, 900, CREAM);
      write(g, 'since 1923', w / 2, h * 0.76, h * 0.2, w * 0.6, 700, CORN);
    },
    vane(g, w, h) {
      fill(g, '#dfe4e5', 0, 0, w, h);
      fill(g, RED, 0, 0, w, h * 0.1);
      fill(g, RED, 0, h * 0.9, w, h * 0.1);
      write(g, 'HOLLOWBROOK', w / 2, h * 0.53, h * 0.46, w * 0.9, 900, RED);
    },
    star: (g, w) => quilt(g, w, ['#27506e', '#e8b83c', '#c8492f', '#f6eeda']),
    rose: (g, w) => quilt(g, w, ['#f3ead2', '#2f6b4a', '#c8492f', '#27506e']),
    barn(g, w, h) {
      fill(g, CREAM, 0, 0, w, h);
      write(g, 'THE ROUND BARN  1911', w / 2, h * 0.55, h * 0.62, w * 0.94, 900, RED);
    },
    flag(g, w, h) {
      for (let i = 0; i < 13; i++) fill(g, i % 2 ? '#f6f3ec' : '#b5303a', 0, (i * h) / 13, w, h / 13 + 1);
      fill(g, '#2d3f6e', 0, 0, w * 0.4, (h * 7) / 13);
      for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) disc(g, '#ffffff', w * (0.033 + (r % 2 ? 0.0335 : 0) + c * 0.067), h * (0.054 + r * 0.054), h * 0.017);
    },
  },
};

/** the dogs, by their kennels from left to right */
export const DOGS = ['YUKI', 'KODA', 'SKYE', 'FINN', 'LUNA', 'BIRK'];
/** where the hikers' signpost points, and how long it takes to walk there */
export const ARMS = ['SUMMIT  3 h', 'GLACIER  5 h', 'SKI VILLAGE  2 h', 'WILLOW VALLEY  6 h', 'HOT SPRINGS  1 h'];

/** a paw's print, as large as `r` */
function paw(g: Pen, x: number, y: number, r: number, turn: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.beginPath();
  g.ellipse(0, r * 0.35, r * 0.62, r * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  for (const [a, b] of [[-0.72, -0.25], [-0.27, -0.7], [0.27, -0.7], [0.72, -0.25]]) {
    g.beginPath();
    g.ellipse(a * r, b * r, r * 0.2, r * 0.28, a * 0.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export const EMBER: Sheet = {
  w: 512,
  h: 512,
  on: {
    peaks: [0, 0, 512, 76],
    dogs: [0, 80, 512, 124],
    view: [0, 208, 300, 130],
    ...Object.fromEntries(ARMS.map((_, i) => [`arm${i}`, [304, 208 + i * 42, 206, 38] as const])),
    ...Object.fromEntries(DOGS.map((_, i) => [`dog${i}`, [(i % 3) * 100, 342 + Math.floor(i / 3) * 34, 96, 30] as const])),
  },
  draw: {
    peaks(g, w, h) {
      const wear = boards(g, w, h, 1, '#6a4730', 8);
      raised(g, 'EMBERWOOD PEAKS', w / 2, h * 0.54, h * 0.6, w * 0.92, 900, '#f7e7bd');
      wear();
    },
    dogs(g, w, h) {
      const wear = boards(g, w, h, 3, '#2f5f7a', 21);
      rim(g, '#f0ead8', w, h, 5);
      raised(g, 'SLED DOGS', w * 0.5, h * 0.43, h * 0.5, w * 0.64, 900, '#fff6dc');
      write(g, 'rides over the snow, every day', w * 0.5, h * 0.79, h * 0.16, w * 0.62, 700, '#ffe0a0');
      g.fillStyle = '#ffe0a0';
      for (const e of [-1, 1]) {
        paw(g, w * (0.5 + e * 0.415), h * 0.6, h * 0.2, e * 0.35);
        paw(g, w * (0.5 + e * 0.365), h * 0.27, h * 0.12, e * -0.2);
      }
      wear();
    },
    // the ridge as you see it from there, and what its tops are called
    view(g, w, h) {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#6ea3c4');
      sky.addColorStop(1, '#f0dcb6');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      const tops = [[0.08, 0.5], [0.22, 0.3], [0.36, 0.52], [0.52, 0.2], [0.68, 0.46], [0.82, 0.32], [0.95, 0.54]];
      const ridge = (color: string, by: number, low: number) => shape(g, color, [0, h], ...tops.flatMap(([x, y]): [number, number][] => [[(x - 0.055) * w, h * (low + 0.16)], [x * w, h * (y * by + low - 0.2 * by)]]), [w, h * (low + 0.1)], [w, h]);
      ridge('#8ba2ae', 1, 0.36);
      for (const [x, y] of tops) shape(g, '#f8f5ee', [x * w, h * (y + 0.16)], [(x - 0.03) * w, h * (y + 0.28)], [(x + 0.028) * w, h * (y + 0.27)]);
      ridge('#5f7a62', 0.5, 0.72);
      ['EMBERPEAK', 'THE ANVIL', 'OLD GOAT'].forEach((name, i) => write(g, name, w * [0.52, 0.2, 0.83][i], h * [0.13, 0.21, 0.25][i], h * 0.105, w * 0.3, 800, INK));
      rim(g, '#5a3f2c', w, h, 4);
    },
    ...Object.fromEntries(
      ARMS.map((text, i) => [
        `arm${i}`,
        (g: Pen, w: number, h: number) => {
          fill(g, '#efc02f', 0, 0, w, h);
          write(g, text, w * 0.47, h * 0.55, h * 0.6, w * 0.8, 900, INK);
        },
      ]),
    ),
    ...Object.fromEntries(
      DOGS.map((name, i) => [
        `dog${i}`,
        (g: Pen, w: number, h: number) => {
          fill(g, '#f0ead8', 0, 0, w, h);
          write(g, name, w / 2, h * 0.55, h * 0.72, w * 0.88, 900, '#7a3222');
        },
      ]),
    ),
  },
};

const onto = (sheet: Sheet) => (what: string, g: THREE.BufferGeometry) => {
  const [x, y, w, h] = sheet.on[what];
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // half a pixel in, or its neighbor would show along the edges
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 0.5 + uv.getX(i) * (w - 1)) / sheet.w, 1 - (y + 0.5 + (1 - uv.getY(i)) * (h - 1)) / sheet.h);
  return g;
};
/** Have a shape whose corners go from 0 to 1 show something on Hollowbrook's sheet, or on Emberwood's. */
export const hollow = onto(HOLLOW);
export const ember = onto(EMBER);
/** the same on a board so wide and high */
export const hollowBoard = (what: string, w: number, h: number) => hollow(what, new THREE.PlaneGeometry(w, h));
export const emberBoard = (what: string, w: number, h: number) => ember(what, new THREE.PlaneGeometry(w, h));

/** The sheet of a land, on what shows it. */
export function painted(land: 'rolling' | 'emberwood', dusk: boolean) {
  const { w, h, on, draw } = land === 'rolling' ? HOLLOW : EMBER;
  const map = picture(w, h, (g) => {
    for (const [what, [x, y, wide, high]] of Object.entries(on)) {
      g.save();
      g.translate(x, y);
      g.beginPath();
      g.rect(0, 0, wide, high);
      g.clip();
      draw[what](g, wide, high);
      g.restore();
    }
  });
  return new THREE.MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: dusk ? 0.34 : 0.2 });
}
