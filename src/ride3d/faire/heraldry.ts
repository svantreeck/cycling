/** What's painted on the flags, banners, shields and signs of the castle and the faire, all of it on one sheet. */
import * as THREE from 'three/webgpu';
import { picture } from '../signs';

/** the colors all of it is painted in, each of which has a spot on the sheet for what's plain */
export const PAINTS = {
  red: '#c5392d',
  gold: '#e9b73a',
  blue: '#2b5a9e',
  white: '#f6efe0',
  green: '#2f7a4a',
  purple: '#6b3f8f',
  black: '#2a2830',
  teal: '#23808a',
  orange: '#e07b2e',
  pink: '#d9718f',
} as const;
export type Paint = keyof typeof PAINTS;
type Pen = CanvasRenderingContext2D;

const shape = (g: Pen, color: Paint, pts: [number, number][]) => {
  g.fillStyle = PAINTS[color];
  g.beginPath();
  pts.forEach(([x, y]) => g.lineTo(x, y));
  g.fill();
};
const disc = (g: Pen, color: Paint, x: number, y: number, r: number) => {
  g.fillStyle = PAINTS[color];
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const line = (g: Pen, color: Paint, wide: number, draw: () => void) => {
  g.strokeStyle = PAINTS[color];
  g.lineWidth = wide;
  g.lineCap = 'round';
  g.beginPath();
  draw();
  g.stroke();
};

/** coats of arms: the color they're on, the one that goes with it, and what's drawn in the middle of a field `w` wide and 100 high */
export const ARMS = {
  // the castle's own: a chain wheel
  wheel: {
    on: 'blue',
    with: 'gold',
    draw(g, w) {
      const [x, y] = [w / 2, 50];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        disc(g, 'gold', x + Math.cos(a) * 33, y + Math.sin(a) * 33, 4.6);
      }
      disc(g, 'gold', x, y, 33);
      disc(g, 'blue', x, y, 23);
      line(g, 'gold', 6.5, () => {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26);
        }
      });
      disc(g, 'gold', x, y, 9);
      disc(g, 'blue', x, y, 3.5);
    },
  },
  tower: {
    on: 'red',
    with: 'white',
    draw(g, w) {
      const x = w / 2;
      shape(g, 'white', [[-20, 82], [-16, 42], [-22, 42], [-22, 18], [-13, 18], [-13, 27], [-5, 27], [-5, 18], [5, 18], [5, 27], [13, 27], [13, 18], [22, 18], [22, 42], [16, 42], [20, 82]].map(([a, b]) => [x + a, b]));
      shape(g, 'red', [[-6, 82], [-6, 65], [0, 57], [6, 65], [6, 82]].map(([a, b]) => [x + a, b]));
    },
  },
  checks: {
    on: 'gold',
    with: 'black',
    draw(g, w) {
      g.fillStyle = PAINTS.black;
      for (let i = 0; i * 20 < w; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) g.fillRect(i * 20, j * 20, 20, 20);
    },
  },
  cross: {
    on: 'white',
    with: 'red',
    draw(g, w) {
      g.fillStyle = PAINTS.red;
      g.fillRect(w / 2 - 11, 0, 22, 100);
      g.fillRect(0, 39, w, 22);
    },
  },
  // a willow, for the valley
  willow: {
    on: 'green',
    with: 'white',
    draw(g, w) {
      const x = w / 2;
      shape(g, 'white', [[x - 9, 88], [x - 4, 44], [x + 4, 44], [x + 9, 88]]);
      line(g, 'white', 5.5, () => {
        for (const [out, up, down] of [[12, 14, 58], [22, 20, 68], [31, 30, 62]])
          for (const e of [-1, 1]) {
            g.moveTo(x, 46);
            g.quadraticCurveTo(x + e * out * 0.7, up, x + e * out, 46);
            g.lineTo(x + e * (out + 1), down);
          }
      });
    },
  },
  chevrons: {
    on: 'purple',
    with: 'gold',
    draw(g, w) {
      const x = w / 2;
      for (const y of [22, 50]) shape(g, 'gold', [[x - 40, y + 34], [x, y], [x + 40, y + 34], [x + 40, y + 48], [x, y + 14], [x - 40, y + 48]]);
    },
  },
  quarters: {
    on: 'white',
    with: 'blue',
    draw(g, w) {
      g.fillStyle = PAINTS.blue;
      g.fillRect(0, 0, w / 2, 50);
      g.fillRect(w / 2, 50, w / 2, 50);
      for (const [a, b] of [[0.25, 25], [0.75, 75]]) disc(g, 'gold', w * a, b, 12);
    },
  },
  sun: {
    on: 'teal',
    with: 'gold',
    draw(g, w) {
      const at = (a: number, r: number): [number, number] => [w / 2 + Math.cos(a) * r, 50 + Math.sin(a) * r];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        shape(g, 'gold', [at(a - 0.2, 18), at(a, i % 2 ? 31 : 40), at(a + 0.2, 18)]);
      }
      disc(g, 'gold', w / 2, 50, 20);
    },
  },
} satisfies Record<string, { on: Paint; with: Paint; draw: (g: Pen, w: number) => void }>;
export type Arms = keyof typeof ARMS;
const NAMES = Object.keys(ARMS) as Arms[];
/** all but the castle's own */
export const MERRY_ARMS = NAMES.filter((n) => n !== 'wheel');

type Spot = readonly [x: number, y: number, w: number, h: number];
/** the sheet (px): the arms on squares, the same on what's half as wide again, the signs, and a spot of each paint */
const [W, H] = [1024, 1024];
const CELL = 128;
const WIDE = CELL * 1.5;
const square = (arms: Arms): Spot => [NAMES.indexOf(arms) * CELL, 0, CELL, CELL];
const oblong = (arms: Arms): Spot => [(NAMES.indexOf(arms) % 5) * WIDE, CELL * (1 + Math.floor(NAMES.indexOf(arms) / 5)), WIDE, CELL];
const plain = (paint: Paint): Spot => [W - 24 * (1 + Object.keys(PAINTS).indexOf(paint)), H - 24, 24, 24];
const SIGNS = {
  arch: [0, 384, 1024, 104],
  shop: [0, 492, 640, 92],
  tavern: [644, 492, 380, 92],
  board: [0, 588, 420, 260],
  archery: [424, 588, 300, 80],
  lists: [424, 672, 300, 176],
  baker: [728, 588, 146, 62],
  potter: [878, 588, 146, 62],
  smith: [728, 654, 146, 62],
  weaver: [878, 654, 146, 62],
  fruit: [728, 720, 146, 62],
  fortunes: [878, 720, 146, 62],
  mead: [728, 786, 146, 62],
  bowyer: [878, 786, 146, 62],
  photo: [0, 852, 230, 172],
  target: [234, 852, 128, 128],
  cards: [366, 852, 128, 128],
} as const satisfies Record<string, Spot>;
export type Sign = keyof typeof SIGNS;
export type Shown = Arms | Sign;

const spotOf = (what: Shown): Spot => (what in SIGNS ? SIGNS[what as Sign] : square(what as Arms));
/** where a spot (0…1 from its left, and up from its foot) of something is on the sheet: half a pixel in, or its neighbor would show along the edges */
const uvAt = ([x, y, w, h]: Spot, u: number, v: number): [number, number] => [(x + 0.5 + u * (w - 1)) / W, 1 - (y + 0.5 + (1 - v) * (h - 1)) / H];
/** the same on a flag half as wide again as it's high */
export const onFlag = (arms: Arms, u: number, v: number) => uvAt(oblong(arms), u, v);
export const onSquare = (arms: Arms, u: number, v: number) => uvAt(square(arms), u, v);
export const plainUv = (paint: Paint) => uvAt(plain(paint), 0.5, 0.5);

/** Have a shape whose picture goes from 0 to 1 each way show a sign, or a coat of arms. */
export function showing(g: THREE.BufferGeometry, what: Shown) {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...uvAt(spotOf(what), uv.getX(i), uv.getY(i)));
  return g;
}

const PARCHMENT = '#f0e2bd';
const INK = '#4a2a1c';
/** lettering of the time, more or less */
const LETTERS = "'Luminari', 'Palatino', 'Palatino Linotype', 'Book Antiqua', Georgia, serif";
function letter(g: Pen, text: string, x: number, y: number, px: number, w: number, color: string, weight = 700) {
  g.font = `${weight} ${px}px ${LETTERS}`;
  const wide = g.measureText(text).width;
  if (wide > w) g.font = `${weight} ${(px * w) / wide}px ${LETTERS}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

/** A sign's ground, with a line round its edge. */
function ground(g: Pen, [x, y, w, h]: Spot, back: string, edge: string, wide = 4) {
  g.fillStyle = back;
  g.fillRect(x, y, w, h);
  g.strokeStyle = edge;
  g.lineWidth = wide;
  g.strokeRect(x + wide * 1.8, y + wide * 1.8, w - wide * 3.6, h - wide * 3.6);
}

/** a shield with its arms on it, `s` px high, round (x, y) */
function shield(g: Pen, arms: Arms, x: number, y: number, s: number) {
  g.save();
  g.translate(x - s / 2, y - s / 2);
  g.beginPath();
  g.moveTo(s * 0.08, 0);
  g.lineTo(s * 0.92, 0);
  g.quadraticCurveTo(s * 0.96, s * 0.72, s * 0.5, s);
  g.quadraticCurveTo(s * 0.04, s * 0.72, s * 0.08, 0);
  g.clip();
  field(g, arms, 100, s / 100);
  g.restore();
}
/** arms over a whole field, `w` × 100 in units of `size` px */
function field(g: Pen, arms: Arms, w: number, size: number) {
  g.save();
  g.scale(size, size);
  g.fillStyle = PAINTS[ARMS[arms].on];
  g.fillRect(0, 0, w, 100);
  ARMS[arms].draw(g, w);
  g.restore();
}

/** someone's painted head-to-toe on the board that visitors put their own faces through */
function sitter(g: Pen, x: number, y: number, robe: Paint, trim: Paint, crown: boolean) {
  shape(g, robe, [[x - 40, y + 118], [x - 30, y + 26], [x + 30, y + 26], [x + 40, y + 118]]);
  shape(g, trim, [[x - 9, y + 118], [x - 6, y + 30], [x + 6, y + 30], [x + 9, y + 118]]);
  disc(g, 'white', x, y + 28, 15);
  if (crown) shape(g, 'gold', [[x - 21, y - 14], [x - 24, y - 40], [x - 11, y - 27], [x, y - 44], [x + 11, y - 27], [x + 24, y - 40], [x + 21, y - 14]]);
  else shape(g, robe, [[x - 21, y - 12], [x + 4, y - 50], [x + 21, y - 12]]);
  disc(g, 'orange', x, y + 2, 24);
  // the hole for the face
  g.fillStyle = '#241d18';
  g.beginPath();
  g.arc(x, y + 3, 17, 0, Math.PI * 2);
  g.fill();
}

function paint(g: Pen) {
  for (const arms of NAMES) {
    for (const [[x, y], w] of [[square(arms), 100], [oblong(arms), 150]] as const) {
      g.save();
      g.translate(x, y);
      field(g, arms, w, CELL / 100);
      g.restore();
    }
  }
  for (const p of Object.keys(PAINTS) as Paint[]) {
    const [x, y, w, h] = plain(p);
    g.fillStyle = PAINTS[p];
    g.fillRect(x, y, w, h);
  }

  const mid = ([x, , w]: Spot) => x + w / 2;
  let at: Spot = SIGNS.arch;
  ground(g, at, PAINTS.red, PAINTS.gold, 5);
  letter(g, 'RENAISSANCE FAIRE', mid(at), at[1] + 55, 74, 820, PAINTS.white);
  for (const e of [-1, 1]) shield(g, 'wheel', mid(at) + e * 460, at[1] + 52, 66);

  at = SIGNS.shop;
  ground(g, at, '#2c4a3a', PAINTS.gold);
  letter(g, 'CASTLE GIFTS', mid(at), at[1] + 49, 62, 440, PAINTS.gold);
  shield(g, 'tower', at[0] + 52, at[1] + 46, 58);
  shield(g, 'wheel', at[0] + at[2] - 52, at[1] + 46, 58);

  at = SIGNS.tavern;
  ground(g, at, '#5a3524', PAINTS.gold);
  letter(g, 'THE THIRSTY KNIGHT', mid(at), at[1] + 48, 40, 330, PAINTS.gold);

  at = SIGNS.board;
  ground(g, at, PARCHMENT, PAINTS.red, 6);
  shield(g, 'wheel', mid(at), at[1] + 54, 62);
  for (const e of [-1, 1]) shield(g, e < 0 ? 'tower' : 'checks', mid(at) + e * 82, at[1] + 54, 46);
  letter(g, 'RENAISSANCE', mid(at), at[1] + 114, 52, 360, PAINTS.red);
  letter(g, 'FAIRE', mid(at), at[1] + 160, 52, 360, PAINTS.red);
  letter(g, 'at Willow Castle', mid(at), at[1] + 199, 29, 350, INK, 600);
  letter(g, 'Jousting · Archery · Crafts', mid(at), at[1] + 231, 25, 360, INK, 600);

  at = SIGNS.archery;
  ground(g, at, '#2c4a3a', PAINTS.gold);
  letter(g, 'ARCHERY', mid(at), at[1] + 42, 46, 240, PAINTS.white);

  at = SIGNS.lists;
  ground(g, at, PARCHMENT, INK);
  letter(g, 'THE JOUST', mid(at), at[1] + 32, 32, 250, INK);
  for (const [e, arms, points] of [[-1, 'tower', 'IIII'], [1, 'wheel', 'III']] as const) {
    shield(g, arms, mid(at) + e * 76, at[1] + 82, 60);
    letter(g, points, mid(at) + e * 76, at[1] + 140, 36, 90, INK);
  }
  letter(g, 'v.', mid(at), at[1] + 84, 34, 50, INK, 600);

  for (const [name, text, back] of [['baker', 'BAKER', '#8a4f2c'], ['potter', 'POTTER', '#7a3f33'], ['smith', 'SMITH', '#3a3a44'], ['weaver', 'WEAVER', '#54407a'], ['fruit', 'FRUIT', '#3f6b3a'], ['fortunes', 'FORTUNES', '#40306a'], ['mead', 'MEAD', '#8a6420'], ['bowyer', 'BOWYER', '#35563f']] as const) {
    at = SIGNS[name];
    ground(g, at, back, PAINTS.gold, 2.5);
    letter(g, text, mid(at), at[1] + 33, 29, 122, PAINTS.white);
  }

  at = SIGNS.photo;
  g.fillStyle = '#8fc0dc';
  g.fillRect(...(at as unknown as [number, number, number, number]));
  shape(g, 'green', [[at[0], at[1] + 172], [at[0], at[1] + 120], [at[0] + 115, at[1] + 104], [at[0] + 230, at[1] + 124], [at[0] + 230, at[1] + 172]]);
  sitter(g, at[0] + 68, at[1] + 58, 'red', 'gold', true);
  sitter(g, at[0] + 164, at[1] + 58, 'blue', 'white', false);

  at = SIGNS.target;
  g.fillStyle = '#d9b872';
  g.fillRect(...(at as unknown as [number, number, number, number]));
  for (const [r, c] of [[60, 'white'], [48, 'black'], [36, 'blue'], [24, 'red'], [12, 'gold']] as const) disc(g, c, mid(at), at[1] + 64, r);

  at = SIGNS.cards;
  g.fillStyle = '#6a4a34';
  g.fillRect(...(at as unknown as [number, number, number, number]));
  NAMES.concat(NAMES[0]).forEach((arms, i) => {
    const [x, y] = [at[0] + 9 + (i % 3) * 39, at[1] + 8 + Math.floor(i / 3) * 39];
    g.fillStyle = PAINTS.white;
    g.fillRect(x - 2, y - 2, 36, 36);
    g.save();
    g.translate(x, y);
    field(g, arms, 100, 0.32);
    g.restore();
  });
}

/** The sheet, for the materials of all that's painted: like the boards over the road, it's easy to read in the shade and after dark. */
export const heraldry = () => picture(W, H, paint);
/** what's nailed up: signs and shields */
export const signMaterial = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.4 });
