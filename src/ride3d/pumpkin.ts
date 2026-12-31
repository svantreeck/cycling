/** A pumpkin: ribbed, with its stalk. In a field it's among large leaves that have begun to wither, and once it's picked it has none. */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Col, Kit } from './kit';
import { packed } from './slim';

type P = readonly [number, number, number];

const LOBES = 8;
/** from its hollow top down: how far out it is and how high (m), where that looks (out and up), and how light it is there */
const RINGS = [
  { r: 0, y: 0.21, facing: [0.1, 1], light: 0.62 },
  { r: 0.26, y: 0.31, facing: [0.42, 0.9], light: 1.06 },
  { r: 0.44, y: 0.08, facing: [0.97, 0.22], light: 1 },
  { r: 0.33, y: -0.2, facing: [0.85, -0.5], light: 0.6 },
] as const;
/** how far in it goes between two ribs, how much darker it is down there, and how far each rib turns away toward it: that's what makes it look round */
const GROOVE = { r: 0.87, light: 0.68, turn: 0.75 };
const [ORANGE, STALK] = ['#e8822a', '#7f7f42'];
/** how wide it is, and how high its middle is over what it lies on (m) */
const [WIDE_M, UP_M] = [0.88, 0.2];
/** where its leaves are: which way and how far from its middle, how large, and how high they stand (m) */
const LEAVES = [
  { a: 0.3, r: 0.56, size: 0.3, y: 0.1, color: '#8f8a40' },
  { a: 1.7, r: 0.66, size: 0.25, y: 0.02, color: '#a08c3e' },
  { a: 2.6, r: 0.52, size: 0.28, y: 0.14, color: '#7d803a' },
  { a: 3.9, r: 0.7, size: 0.26, y: 0.04, color: '#a5823a' },
  { a: 5.2, r: 0.58, size: 0.31, y: 0.08, color: '#878640' },
];
/** half of a leaf, from its notch round to its tip: how far along and across */
const HALF: [number, number][] = [[-0.42, 0.4], [0.02, 0.62], [0.52, 0.36]];

/** Its height is counted from where it grows, 0.2 m above the ground. */
export function pumpkin({ skin = ORANGE, leaves = LEAVES }: { skin?: Col; leaves?: typeof LEAVES } = {}) {
  const [at, normal, color]: number[][] = [[], [], []];
  const index: number[] = [];
  const c = new THREE.Color();
  const corner = (p: P, n: P, of: Col, light: number) => {
    const long = Math.hypot(...n);
    at.push(...p);
    normal.push(...n.map((v) => v / long));
    color.push(...c.set(of).multiplyScalar(light).toArray());
    return at.length / 3 - 1;
  };
  for (let i = 0; i < LOBES; i++) {
    const rings = RINGS.map(({ r, y, facing: [out, up], light }) =>
      (r ? [-1, 0, 1] : [0]).map((side) => {
        const a = ((i + side / 2) / LOBES) * Math.PI * 2;
        const [far, dark, to] = side ? [r * GROOVE.r, light * GROOVE.light, a + side * GROOVE.turn] : [r, light, a];
        return corner([Math.cos(a) * far, y, Math.sin(a) * far], [Math.cos(to) * out, up, Math.sin(to) * out], skin, dark);
      }),
    );
    rings.slice(1).forEach((now, k) => {
      const above = rings[k];
      for (const j of [0, 1]) {
        if (above.length === 1) index.push(above[0], now[j + 1], now[j]);
        else index.push(above[j], above[j + 1], now[j], above[j + 1], now[j + 1], now[j]);
      }
    });
  }
  // the stalk leans over
  const tip = corner([0.1, 0.46, 0.03], [0.3, 1, 0], STALK, 1.1);
  const foot = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2;
    return corner([Math.cos(a) * 0.055, 0.21, Math.sin(a) * 0.055], [Math.cos(a), 0.2, Math.sin(a)], STALK, 0.75);
  });
  foot.forEach((f, i) => index.push(f, tip, foot[(i + 1) % 3]));
  for (const { a, r, size, y, color: of } of leaves) {
    const [x, z] = [Math.cos(a), Math.sin(a)];
    // it hangs down toward its tip and is folded along its middle
    const spot = (along: number, across: number, up: number): P => [x * (r + along * size) - z * across * size, y + up * size, z * (r + along * size) + x * across * size];
    const notch = corner(spot(-0.2, 0, 0.12), [0, 1, 0], of, 0.8);
    const end = corner(spot(0.9, 0, -0.42), [x * 0.6, 1, z * 0.6], of, 1);
    for (const side of [-1, 1]) {
      const rim = HALF.map(([along, across]) => corner(spot(along, across * side, 0.26 - along * 0.4), [x * 0.3 - z * side * 0.5, 1, z * 0.3 + x * side * 0.5], of, 1.08));
      [...rim.slice(1), end].forEach((next, k) => index.push(notch, ...(side > 0 ? [rim[k], next] : [next, rim[k]])));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g.setIndex(index);
}

/** The pumpkins of a stall, a cart or a patch, all drawn as one. */
export class Pumpkins {
  private all: THREE.BufferGeometry[] = [];

  /** One that lies at (x, y, z) in the kit's frame, `wide` m across: turned by `ry`, and leaning over by `tilt`. `growing`: it still has its leaves. */
  add(k: Kit, x: number, y: number, z: number, wide: number, { skin, ry = x * 7 + z * 3, tilt = 0, growing = false }: { skin?: Col; ry?: number; tilt?: number; growing?: boolean } = {}) {
    const s = wide / WIDE_M;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y + UP_M * s, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, tilt)), new THREE.Vector3(s, s, s));
    this.all.push(pumpkin({ skin, leaves: growing ? LEAVES : [] }).applyMatrix4(m.premultiply(k.frame)));
  }

  /** Its material is one that's smooth, and has the shape's colors. */
  build(mat: THREE.Material) {
    if (!this.all.length) return null;
    const g = mergeGeometries(this.all);
    g.setAttribute('color', new THREE.BufferAttribute(packed(g.getAttribute('color').array), 4, true));
    this.all.forEach((one) => one.dispose());
    this.all = [];
    return new THREE.Mesh(g, mat);
  }
}
