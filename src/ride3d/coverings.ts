/**
 * What roofs are covered with, and old walls built of. Each covering is a small picture that repeats, close to white so
 * that it takes on the color of what it's on. Tiles and stones are larger than life, like the buildings, to read from
 * the road.
 */
import * as THREE from 'three';

export type Covering = 'clay' | 'slate' | 'asphalt' | 'shake' | 'thatch' | 'metal' | 'stone';

/** the side of the square that a picture covers (m), and its size in pixels */
export const SPAN_M = 4;
const PX = 256;

type Pen = CanvasRenderingContext2D;
const grey = (k: number, warm = 0) => `rgb(${[k + warm, k, k - warm].map((c) => Math.round(255 * Math.min(1, Math.max(0, c)))).join()})`;

/** Rows of tiles, each row half a tile along from the last. What crosses the right edge is drawn on the left too. */
function tiles(cols: number, rows: number, rand: () => number, draw: (x: number, y: number, w: number, h: number) => void, uneven = 0) {
  const [w, h] = [PX / cols, PX / rows];
  for (let j = 0; j < rows; j++) {
    const shift = j % 2 ? w / 2 : 0;
    const cuts = Array.from({ length: cols }, (_, i) => i * w + shift + (rand() - 0.5) * uneven * w);
    cuts.forEach((x, i) => {
      const wide = (cuts[i + 1] ?? cuts[0] + PX) - x;
      draw(x, j * h, wide, h);
    });
  }
}

const DRAW: Record<Covering, (g: Pen, rand: () => number) => void> = {
  // rounded tiles in columns, each with a lit back and a dark gap beside it
  clay(g, rand) {
    const [w, h] = [PX / 8, PX / 6];
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 8; i++) {
        const k = 0.82 + rand() * 0.18;
        const warm = (rand() - 0.4) * 0.05;
        const round = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        for (const [at, by] of [[0, 0.5], [0.2, 0.86], [0.45, 1], [0.75, 0.84], [1, 0.46]]) round.addColorStop(at, grey(k * by, warm));
        g.fillStyle = round;
        g.fillRect(i * w, j * h, w + 1, h + 1);
        // the lip at the bottom of each, and its shadow on the next
        g.strokeStyle = 'rgba(255,255,255,0.35)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc((i + 0.5) * w, (j + 1) * h - 11, w * 0.42, 0.35, Math.PI - 0.35);
        g.stroke();
        g.fillStyle = 'rgba(20,10,5,0.5)';
        g.fillRect(i * w, (j + 1) * h - 4, w, 4);
      }
  },
  slate(g, rand) {
    tiles(7, 8, rand, (x, y, w, h) => {
      const k = 0.68 + rand() * 0.32;
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k, -0.02 + rand() * 0.02);
        g.fillRect(x + off, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(x + off, y + h - 6, w, 2.5);
        g.fillStyle = 'rgba(10,12,20,0.55)';
        g.fillRect(x + off, y + h - 3.5, w, 3.5);
        g.fillRect(x + off, y, 1.8, h);
      }
    });
  },
  // short tabs with a grain of colored grit
  asphalt(g, rand) {
    tiles(6, 9, rand, (x, y, w, h) => {
      const k = 0.78 + rand() * 0.2;
      for (const off of [0, -PX]) {
        g.fillStyle = grey(k);
        g.fillRect(x + off, y, w, h);
        g.fillStyle = 'rgba(10,10,14,0.42)';
        g.fillRect(x + off, y + h - 3.5, w, 3.5);
        g.fillRect(x + off, y + h * 0.35, 2.2, h * 0.65);
      }
    });
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
      g.fillRect(rand() * PX, rand() * PX, 1.6, 1.6);
    }
  },
  // split wood: every width, ragged at the bottom, weathered differently
  shake(g, rand) {
    g.fillStyle = grey(0.4);
    g.fillRect(0, 0, PX, PX);
    tiles(
      9,
      6,
      rand,
      (x, y, w, h) => {
        const k = 0.62 + rand() * 0.38;
        const warm = (rand() - 0.5) * 0.06;
        const long = h - 3 - rand() * 7;
        const grain = Array.from({ length: 3 }, () => [rand() * w, rand()]);
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.fillRect(x + off + 1, y, w - 2.2, long);
          for (const [gx, dark] of grain) {
            g.fillStyle = `rgba(20,10,0,${0.1 + dark * 0.16})`;
            g.fillRect(x + off + gx, y, 1.2, long);
          }
          g.fillStyle = 'rgba(255,255,255,0.16)';
          g.fillRect(x + off + 1, y + long - 3, w - 2.2, 2);
        }
      },
      0.6,
    );
  },
  // straw combed down the slope, in thick coats
  thatch(g, rand) {
    g.fillStyle = grey(0.8, 0.02);
    g.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 2400; i++) {
      const [x, y, long] = [rand() * PX, rand() * PX, 16 + rand() * 34];
      g.strokeStyle = grey(0.55 + rand() * 0.45, 0.03);
      g.globalAlpha = 0.55;
      g.lineWidth = 1.2 + rand() * 1.4;
      for (const up of [0, -PX]) {
        g.beginPath();
        g.moveTo(x, y + up);
        g.lineTo(x + (rand() - 0.5) * 5, y + up + long);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    for (let j = 0; j < 2; j++) {
      const low = ((j + 1) * PX) / 2;
      const dark = g.createLinearGradient(0, low - 26, 0, low);
      dark.addColorStop(0, 'rgba(50,30,5,0)');
      dark.addColorStop(1, 'rgba(50,30,5,0.5)');
      g.fillStyle = dark;
      g.fillRect(0, low - 26, PX, 26);
    }
  },
  // long sheets with a raised seam between them
  metal(g, rand) {
    const w = PX / 6;
    for (let i = 0; i < 6; i++) {
      const k = 0.86 + rand() * 0.08;
      g.fillStyle = grey(k, -0.01);
      g.fillRect(i * w, 0, w + 1, PX);
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.fillRect(i * w + 4, 0, 4, PX);
      g.fillStyle = '#ffffff';
      g.fillRect(i * w, 0, 4, PX);
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = rand() < 0.6 ? 'rgba(60,40,30,0.05)' : 'rgba(255,255,255,0.08)';
      g.fillRect(rand() * PX, 0, 2 + rand() * 5, PX);
    }
  },
  // squared blocks in courses, no two alike, with pale mortar worn back between them
  stone(g, rand) {
    g.fillStyle = grey(0.56);
    g.fillRect(0, 0, PX, PX);
    tiles(
      5,
      8,
      rand,
      (x, y, w, h) => {
        const k = 0.7 + rand() * 0.3;
        const warm = (rand() - 0.4) * 0.07;
        const marks = Array.from({ length: 5 }, () => [rand() * (w - 8), rand() * (h - 8), 2 + rand() * 5]);
        for (const off of [0, -PX]) {
          g.fillStyle = grey(k, warm);
          g.beginPath();
          g.roundRect(x + off + 1.5, y + 1.5, w - 3, h - 3, 4);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.2)';
          g.fillRect(x + off + 4, y + 2, w - 8, 2);
          g.fillStyle = 'rgba(25,18,10,0.28)';
          g.fillRect(x + off + 4, y + h - 5, w - 8, 3);
          g.fillStyle = 'rgba(30,24,16,0.12)';
          for (const [a, b, r] of marks) g.fillRect(x + off + 4 + a, y + 4 + b, r, r * 0.7);
        }
      },
      0.55,
    );
  },
};

const pictures = new Map<Covering, THREE.Texture>();
/** drawn when first needed, and kept: every route has the same ones */
function picture(of: Covering) {
  let t = pictures.get(of);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = PX;
    let s = 4711;
    DRAW[of](c.getContext('2d')!, () => (s = (s * 16807) % 2147483647) / 2147483647);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // seen at a slant from the road
    t.anisotropy = 4;
    pictures.set(of, t);
  }
  return t;
}
export const coveringMaterial = (of: Covering) => new THREE.MeshLambertMaterial({ map: picture(of), vertexColors: true, flatShading: true });
