/** Paints, cloths and tapes that are more than a plain color: painted pictures, and shine from a small made-up sky. */
import * as THREE from 'three';
import { flatColor, type Look } from '../game/look';

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function picture(w: number, h: number, draw: Draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const printed = (map: THREE.Texture, more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ map, flatShading: true, ...more });

/** the same scatter every time */
function scatter(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// ---- shine ----

type Sky = (up: number, round: number) => THREE.Color;
const mix = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(k, 0, 1));
const SKIES = {
  /** a bright sky over dark ground, with a hard horizon: metal */
  metal: (up) => (up > 0 ? mix('#ffffff', '#6f93bd', up * 1.5) : mix('#1b1f29', '#8b8478', -up * 1.2)),
  pearl: (up, round) => new THREE.Color().setHSL((0.85 + 0.16 * Math.sin(up * 4 + round * 2) + 1) % 1, 0.6, 0.8),
  /** a film of oil: hues that slide with the angle */
  oil: (up, round) => new THREE.Color().setHSL((1.6 + up * 0.55 + Math.sin(round) * 0.2) % 1, 0.62, 0.46),
} satisfies Record<string, Sky>;
const FACES: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
].map((f) => f.map((a) => new THREE.Vector3(...a)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);

const skies = new Map<keyof typeof SKIES, THREE.CubeTexture>();
/** A sky to reflect. Kept and shared by every rider, so it's never disposed of with one. */
function sky(name: keyof typeof SKIES) {
  let cube = skies.get(name);
  if (!cube) {
    const n = 16;
    const faces = FACES.map(([out, across, down]) => {
      const px = new Uint8Array(n * n * 4);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const d = out.clone().addScaledVector(across, ((i + 0.5) / n) * 2 - 1).addScaledVector(down, ((j + 0.5) / n) * 2 - 1).normalize();
          const c = SKIES[name](d.y, Math.atan2(d.x, d.z)).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
          px.set([c.r * 255, c.g * 255, c.b * 255, 255], (j * n + i) * 4);
        }
      const t = new THREE.DataTexture(px, n, n);
      t.needsUpdate = true;
      return t;
    });
    cube = new THREE.CubeTexture(faces as never);
    cube.colorSpace = THREE.SRGBColorSpace;
    cube.magFilter = cube.minFilter = THREE.LinearFilter;
    cube.generateMipmaps = false;
    cube.needsUpdate = true;
    skies.set(name, cube);
  }
  return cube;
}

export const shiny = (color: string, under: keyof typeof SKIES, reflectivity: number) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, envMap: sky(under), combine: THREE.MixOperation, reflectivity });
export const oilSlick = () => shiny('#2b2350', 'oil', 0.75);

// ---- the frame ----

/** Whether a paint is a picture, to be laid on the frame from the side (see projectFrame). */
export function framePaint(look: Look): THREE.Material {
  const [kit, accent] = [look.kit, look.accent === 'gold' ? '#ffd54f' : look.accent];
  const flat = (draw: Draw) => printed(picture(256, 128, draw, false));
  switch (look.paint) {
    case 'metallic':
      return shiny(kit, 'metal', 0.46);
    case 'pearl':
      return shiny('#f4eef8', 'pearl', 0.45);
    case 'chrome':
      return shiny('#dfe6ee', 'metal', 0.92);
    case 'oil':
      return oilSlick();
    case 'stripes':
      return flat((g, w, h) => {
        g.fillStyle = kit;
        g.fillRect(0, 0, w, h);
        g.fillStyle = accent;
        for (let x = -h; x < w + h; x += 32) {
          g.beginPath();
          for (const [dx, y] of [[0, h], [10, h], [10 + h * 0.4, 0], [h * 0.4, 0]]) g.lineTo(x + dx, y);
          g.fill();
        }
      });
    case 'fade':
      return flat((g, w, h) => {
        const grad = g.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0.12, accent);
        grad.addColorStop(0.85, kit);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      });
    case 'splatter':
      return flat((g, w, h) => {
        g.fillStyle = '#eef0f4';
        g.fillRect(0, 0, w, h);
        const at = scatter(7);
        for (let i = 0; i < 260; i++) {
          g.fillStyle = [kit, accent, '#23252c'][i % 3];
          g.beginPath();
          g.arc(at() * w, at() * h, 1 + at() ** 3 * 7, 0, Math.PI * 2);
          g.fill();
        }
      });
    case 'checker':
      return flat((g, w, h) => {
        for (let x = 0; x < w; x += 6)
          for (let y = 0; y < h; y += 6) {
            g.fillStyle = (x + y) % 12 ? '#17181d' : '#f2f3f5';
            g.fillRect(x, y, 6, 6);
          }
      });
    case 'marble':
      return flat((g, w, h) => {
        g.fillStyle = '#f1f2f5';
        g.fillRect(0, 0, w, h);
        const at = scatter(23);
        for (let i = 0; i < 34; i++) {
          g.strokeStyle = i % 4 ? 'rgba(70,76,92,0.7)' : '#c09a2e';
          g.lineWidth = 1.2 + at() * 2.4;
          let [x, y] = [at() * w, at() * h];
          g.beginPath();
          g.moveTo(x, y);
          for (let k = 0; k < 7; k++) g.lineTo((x += 6 + at() * 10), (y += (at() - 0.35) * 18));
          g.stroke();
        }
      });
    case 'routes':
      // meadow, moraine, lake and ember, from the back wheel to the front
      return flat((g, w, h) => {
        ['#6fae4b', '#d9a441', '#3b8fc4', '#c8482f'].forEach((c, i) => {
          g.fillStyle = c;
          g.fillRect((i * w) / 4, 0, w / 4, h);
          g.fillStyle = '#ffffff';
          if (i) g.fillRect((i * w) / 4 - 2, 0, 4, h);
        });
      });
    default:
      return new THREE.MeshLambertMaterial({ color: flatColor(look.paint), flatShading: true });
  }
}

/** Lay a picture on the frame as if painted on from the side: its left edge at the back wheel, its right at the front. */
export function projectFrame(mesh: THREE.Mesh) {
  const [at, uv] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('uv')];
  for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getZ(i) + 0.52) / 1.08, (at.getY(i) - 0.24) / 0.68);
}

// ---- cloth ----

export interface Cloth {
  torso: THREE.Material;
  /** how often the cloth's picture repeats round the body and up it */
  repeat: [number, number];
  /** the rider's left (+x) and right */
  sleeves: [THREE.Material, THREE.Material];
  sleeveRepeat: [number, number];
}

const fill = (color: string): Draw => (g, w, h) => {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
};
/** a zigzag bolt, `s` tall, round (x, y) */
function bolt(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath();
  for (const [a, b] of [[0.12, -0.5], [-0.26, 0.08], [-0.02, 0.08], [-0.12, 0.5], [0.28, -0.1], [0.03, -0.1]]) g.lineTo(x + a * s, y + b * s);
  g.fill();
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const [a, k] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? r * 0.42 : r];
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.fill();
}

/** The jersey's cloth. `solid` is the plain one in the kit color, `second` in the second color. */
export function jerseyCloth(look: Look, solid: THREE.Material, second: THREE.Material): Cloth {
  const { kit } = look;
  const accent = look.accent === 'gold' ? '#ffd54f' : look.accent;
  /** a small tile, all over */
  const tile = (draw: Draw, repeat: [number, number] = [6, 4], sleeveRepeat: [number, number] = [2, 2]): Cloth => {
    const m = printed(picture(64, 64, (g, w, h) => (fill(kit)(g, w, h), draw(g, w, h))));
    return { torso: m, repeat, sleeves: [m, m], sleeveRepeat };
  };
  /** one picture right round the body: the left side at both edges, the back a quarter of the way along, the chest at three */
  const wrap = (draw: Draw, sleeves: THREE.Material): Cloth => ({ torso: printed(picture(512, 256, draw)), repeat: [1, 1], sleeves: [sleeves, sleeves], sleeveRepeat: [1, 1] });

  switch (look.design) {
    case 'polka':
      return tile((g) => {
        g.fillStyle = accent;
        for (const [x, y] of [[16, 16], [48, 48]]) {
          g.beginPath();
          g.arc(x, y, 8, 0, Math.PI * 2);
          g.fill();
        }
      });
    case 'hoops':
      return tile((g) => { g.fillStyle = accent; g.fillRect(0, 20, 64, 26); }, [1, 5], [1, 3]);
    case 'argyle':
      return tile((g) => {
        g.fillStyle = accent;
        g.beginPath();
        for (const [x, y] of [[32, 4], [58, 32], [32, 60], [6, 32]]) g.lineTo(x, y);
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.75)';
        g.lineWidth = 2;
        g.beginPath();
        for (const [a, b, c, d] of [[0, 0, 64, 64], [64, 0, 0, 64]]) { g.moveTo(a, b); g.lineTo(c, d); }
        g.stroke();
      }, [6, 3]);
    case 'checker':
      return tile((g) => { g.fillStyle = accent; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32); }, [7, 4], [3, 2]);
    case 'stars':
      return tile((g) => { g.fillStyle = accent; star(g, 18, 18, 11); star(g, 48, 46, 8); g.fillRect(46, 10, 3, 3); g.fillRect(12, 50, 3, 3); });
    case 'split':
      return {
        ...wrap((g, w, h) => {
          fill(kit)(g, w, h);
          g.fillStyle = accent;
          // the rider's right half: from the middle of the back to the middle of the chest
          g.fillRect(w * 0.25, 0, w * 0.5, h);
        }, solid),
        sleeves: [solid, second],
      };
    case 'fade': {
      const down = (from: string, to: string): Draw => (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0.1, from);
        grad.addColorStop(0.95, to);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      };
      return wrap(down(kit, accent), printed(picture(16, 64, down(accent, kit))));
    }
    case 'summit':
      return wrap((g, w, h) => {
        const dusk = g.createLinearGradient(0, 0, 0, h);
        for (const [at, c] of [[0, '#2b2358'], [0.4, '#a2477c'], [0.72, '#ff9a5a']] as const) dusk.addColorStop(at, c);
        g.fillStyle = dusk;
        g.fillRect(0, 0, w, h);
        // a big peak on the back and on the chest, with lower ones between
        const peaks: [number, number, number][] = [[0, 0.62, 90], [0.12, 0.55, 80], [0.4, 0.6, 90], [0.5, 0.64, 80], [0.62, 0.55, 80], [0.88, 0.6, 90], [1, 0.62, 90], [0.25, 0.22, 120], [0.75, 0.22, 120]];
        for (const [x, top, half] of peaks) {
          const [px, py] = [x * w, top * h];
          g.fillStyle = top < 0.3 ? '#3a3f6b' : '#2c2f55';
          g.beginPath();
          for (const [a, b] of [[px, py], [px + half, h], [px - half, h]]) g.lineTo(a, b);
          g.fill();
          const s = half * 0.36;
          const drop = (h - py) * 0.36;
          g.fillStyle = '#f4f7ff';
          g.beginPath();
          for (const [a, b] of [[px, py], [px + s, py + drop], [px + s * 0.4, py + drop * 0.72], [px, py + drop * 1.12], [px - s * 0.45, py + drop * 0.74], [px - s, py + drop]]) g.lineTo(a, b);
          g.fill();
        }
      }, new THREE.MeshLambertMaterial({ color: '#3b2a63', flatShading: true }));
    case 'sprint':
      return wrap((g, w, h) => {
        fill('#14a44d')(g, w, h);
        g.fillStyle = '#0b6b32';
        for (const x of [0, 0.5, 1]) g.fillRect(x * w - 26, 0, 52, h);
        g.fillStyle = '#ffffff';
        for (const x of [0.25, 0.75]) bolt(g, x * w, h * 0.45, 130);
      }, new THREE.MeshLambertMaterial({ color: '#14a44d', flatShading: true }));
    default:
      return { torso: solid, repeat: [1, 1], sleeves: [solid, solid], sleeveRepeat: [1, 1] };
  }
}

// ---- bar tape ----

export function tapeOf(tape: string, solid: (color: string) => THREE.Material, gold: THREE.Material): THREE.Material {
  if (tape === 'gold') return gold;
  if (tape === 'candy') {
    const map = picture(32, 32, (g) => {
      fill('#ffffff')(g, 32, 32);
      g.fillStyle = '#e23b3b';
      for (const x of [-32, 0, 32]) {
        g.beginPath();
        for (const [a, b] of [[x, 32], [x + 16, 32], [x + 48, 0], [x + 32, 0]]) g.lineTo(a, b);
        g.fill();
      }
    });
    map.repeat.set(18, 1);
    return printed(map);
  }
  if (tape === 'streak')
    return printed(
      picture(128, 4, (g) => {
        const grad = g.createLinearGradient(0, 0, 128, 0);
        // hottest at the stem, in the middle
        for (const [at, c] of [[0, '#d7261e'], [0.28, '#ff7a1f'], [0.5, '#ffee6b'], [0.72, '#ff7a1f'], [1, '#d7261e']] as const) grad.addColorStop(at, c);
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 4);
      }),
      { emissive: '#3a1400' },
    );
  return solid(tape);
}
