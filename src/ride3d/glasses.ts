/**
 * Riding glasses: one wide lens that wraps round to the temples, with a notch for the nose. The frame goes all the way round
 * it, or only over it like a brow, and then holds the lens at the nose as well. And a helmet's visor, which is as wide a lens
 * without a notch, down from the shell.
 */
import * as THREE from 'three/webgpu';
import type { Gear } from '../game/look';
import { shiny } from './finishes';
import { Batch, loft, v, type Ring } from './riderParts';

const { lerp, smoothstep } = THREE.MathUtils;

/** how far round the head the lens goes to either side (radians) */
const ROUND = 1.14;
/** places on it, from the nose (0) to the temples (1): closer together where the notch is */
const HALF = [0, 0.035, 0.07, 0.105, 0.14, 0.19, 0.27, 0.4, 0.55, 0.7, 0.83, 0.93, 1];
const ACROSS = [...HALF.slice(1).reverse().map((u) => -u), ...HALF];
/** the lens's upper and lower edge there (m, up from the middle of the head) */
const top = (u: number) => 0.013 - 0.004 * u * u;
const low = (u: number) => -0.04 + 0.027 * Math.exp(-((u / 0.105) ** 2)) + 0.03 * smoothstep(Math.abs(u), 0.5, 1.12);

/** A place on the lens, 0…1 of the way up, or `out` m from it. It bulges a little, and the top is further from the face. */
function on(u: number, up: number, out = 0) {
  const y = lerp(low(u), top(u), up);
  const r = out + 0.002 * (1 - (2 * up - 1) ** 2);
  return v((0.0965 + r) * Math.sin(u * ROUND), y, (0.103 + r) * Math.cos(u * ROUND) + 0.005 + 0.09 * y);
}

/** A lens over these places, in colors from its upper to its lower edge if there are any. */
function lens(place: typeof on, across: number[], colors?: string[]) {
  const shades = colors?.map((c) => new THREE.Color(c));
  const rows = [0, 0.25, 0.5, 0.75, 1];
  const [pos, col, index]: number[][] = [[], [], []];
  const w = across.length;
  rows.forEach((up, j) =>
    across.forEach((u, i) => {
      pos.push(...place(u, up).toArray());
      if (shades) col.push(...new THREE.Color().lerpColors(shades[1], shades[0], up).toArray());
      const a = j * w + i;
      if (j && i) index.push(a - w - 1, a - w, a, a - w - 1, a, a - 1);
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  if (shades) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A rim along places on the lens: so high and so thick to either side of its line (m). */
function rim(line: THREE.Vector3[], high: number, thick: number) {
  const rings = line.map((c, i): Ring => {
    const along = new THREE.Vector3().subVectors(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]).normalize();
    const out = v(c.x, 0, c.z).normalize();
    const b = new THREE.Vector3().crossVectors(out, along).normalize();
    return { c, a: new THREE.Vector3().crossVectors(along, b).multiplyScalar(thick), b: b.multiplyScalar(high) };
  });
  return loft(rings, { seg: 6 });
}

/** a dark mirror, with so much of a sheen (0…1) in the colors of a drop of oil */
function mirrored(sheen: number) {
  const m = shiny('#1d2438', 'oil', sheen);
  m.flatShading = false;
  return m;
}

/** What each pair looks like: its lens, and whether the frame goes all the way round. */
const PAIRS: Record<Exclude<Gear['glasses'], 'none'>, { lens: () => THREE.Material; colors?: [top: string, low: string]; framed?: boolean }> = {
  shades: { lens: () => new THREE.MeshLambertMaterial({ vertexColors: true }), colors: ['#16171f', '#565a72'], framed: true },
  mirror: { lens: () => mirrored(0.42) },
  amber: { lens: () => new THREE.MeshLambertMaterial({ vertexColors: true }), colors: ['#e8431a', '#ffd23f'] },
};

/** Put a pair on a head whose middle is at `at`. */
export function buildGlasses(b: Batch, pair: keyof typeof PAIRS, at: THREE.Vector3, m: Record<'black' | 'trim', THREE.Material>) {
  const { lens: glass, colors, framed } = PAIRS[pair];
  const put = new THREE.Matrix4().setPosition(at);
  const frame = framed ? m.black : m.trim;
  b.add(glass(), lens(on, ACROSS, colors), put);
  b.add(frame, rim(ACROSS.map((u) => on(u, 1, 0.001)), 0.0042, 0.0034), put);
  // round the notch, and on along the lower edge if it's framed
  b.add(frame, rim(ACROSS.filter((u) => framed || Math.abs(u) < 0.2).map((u) => on(u, 0, 0.001)), 0.003, 0.003), put);
  for (const side of [-1, 1]) {
    if (framed) b.add(frame, rim([0, 0.5, 1].map((up) => on(side, up, 0.001)), 0.003, 0.003), put);
    // over the ear and down a little behind it
    const from = on(side, 0.6);
    const arm = [[from.x, from.y, from.z, 0.0085], [side * 0.0925, from.y + 0.001, 0.03, 0.0062], [side * 0.0945, 0.006, -0.01, 0.0045], [side * 0.0925, 0.001, -0.036, 0.004], [side * 0.085, -0.01, -0.055, 0.003]];
    b.add(m.trim, loft(arm.map(([x, y, z, high]) => ({ c: v(x, y, z), a: v(0.0022, 0, 0), b: v(0, high, 0) })), { seg: 6 }), put);
  }
}

/** A place on a visor, like on a lens: above, it's just in front of the shell's edge, and below closer to the face. */
function onVisor(u: number, up: number, out = 0) {
  const far = Math.abs(u);
  const y = lerp(-0.036 + 0.028 * far ** 4, 0.053 - 0.006 * u * u, up);
  const r = lerp(0.1325 - 0.0135 * far ** 3, 0.112, (1 - up) ** 3) + out;
  return v(r * Math.sin(u * 1.2), y, r * Math.cos(u * 1.2));
}

/** Put a dark visor on a head whose middle is at `at`, in front of a helmet's shell. It hides any glasses. */
export function buildVisor(b: Batch, at: THREE.Vector3, edge: THREE.Material) {
  const put = new THREE.Matrix4().setPosition(at);
  const half = [0, 0.13, 0.26, 0.38, 0.49, 0.59, 0.68, 0.76, 0.83, 0.89, 0.95, 1];
  const across = [...half.slice(1).reverse().map((u) => -u), ...half];
  b.add(mirrored(0.05), lens(onVisor, across), put);
  b.add(edge, rim(across.map((u) => onVisor(u, 1)), 0.0028, 0.002), put);
}
