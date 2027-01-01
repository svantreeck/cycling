/** Boulders, standing stones and fallen blocks: rough shapes with the grain of stone on them, and moss where they face the sky. */
import * as THREE from 'three/webgpu';
import { clad, lit } from './coverings';
import { Kit, made, ROCK, rng, type Col, type Shape, type Xf } from './kit';
import { fitted } from './walls';

/** how many shapes of boulder there are: turned every way, no two look alike */
const SHAPES = 7;
const MOSS: Col = '#7d8f45';

/** push every corner in or out, those in the same place by as much, so that no gap opens */
function roughen(g: THREE.BufferGeometry, seed: number, by: number) {
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const waves = Array.from({ length: 3 }, (_, i) => {
    const r = rng(seed * 97 + i * 31 + 7);
    return [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(4 + i * 4.5), r() * 6, 1 / (1 + i * 0.7)] as const;
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = waves.reduce((sum, [dir, turn, much]) => sum + Math.sin(v.dot(dir) + turn) * much, 0);
    v.multiplyScalar(1 + k * by * 0.55).toArray(p.array, i * 3);
  }
  return g;
}

/** they have 20 triangles times the square of this, and those to be seen from up close more */
const CUTS = { plain: 2, fine: 4 };
/** planes that a boulder was split along, and how far from its middle those are, as shares of its size */
const SPLITS = { n: 14, near: 0.38, far: 0.5 };
/** the higher, the sharper the edges between them */
const SHARP = 16;

/** A boulder about 1 m across, round its own middle: split from the rock along flat planes, with the edges between them worn round. */
function splitRock(seed: number, cuts: number) {
  const r = rng(seed * 131 + 17);
  const planes = Array.from({ length: SPLITS.n }, (_, i) => {
    // spread evenly over all directions, and then each of them moved a little
    const [up, a] = [1 - (2 * i + 1) / SPLITS.n, i * 2.4];
    const out = Math.sqrt(1 - up * up);
    const way = new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out).add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.7)).normalize();
    return { way, far: SPLITS.near + r() * (SPLITS.far - SPLITS.near) };
  });
  const g = new THREE.IcosahedronGeometry(1, cuts - 1);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const over = planes.reduce((sum, { way, far }) => sum + Math.max(0, v.dot(way) / far) ** SHARP, 0);
    v.multiplyScalar(over ** (-1 / SHARP)).toArray(p.array, i * 3);
  }
  return roughen(g, seed, 0.03);
}

const shapes = new Map<number, THREE.BufferGeometry[]>();
function boulders(cuts = CUTS.plain) {
  const all = shapes.get(cuts) ?? Array.from({ length: SHAPES }, (_, i) => splitRock(i, cuts));
  shapes.set(cuts, all);
  return all;
}

/** The shape as it will stand: scaled and turned, but not moved. */
function turned(shape: THREE.BufferGeometry, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 }: Xf) {
  const g = shape.index ? shape.toNonIndexed() : shape.clone();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  return fitted(g);
}

/** the faces of a shape that look up more than `than` (1: level), lifted a little off it */
function facingUp(g: THREE.BufferGeometry, than: number) {
  const [p, n, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
  const [pos, map]: number[][] = [[], []];
  for (let i = 0; i < p.count; i += 3) {
    if (n.getY(i) < than) continue;
    for (let k = i; k < i + 3; k++) {
      pos.push(p.getX(k) + n.getX(k) * 0.03, p.getY(k) + n.getY(k) * 0.03, p.getZ(k) + n.getZ(k) * 0.03);
      map.push(uv.getX(k), uv.getY(k));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(map, 2));
  out.computeVertexNormals();
  return pos.length ? out : null;
}

/** how far the edge of the moss wanders, up and down the stone, and how thick it gets away from that (m) */
const WANDERS = 0.16;
const MOSS_M = [0.015, 0.06];

/** The same for a boulder with many corners: the moss ends along a line that wanders, and not where triangles do. */
function mossOver(g: THREE.BufferGeometry, than: number) {
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const key = (i: number) => `${p.getX(i).toFixed(3)} ${p.getY(i).toFixed(3)} ${p.getZ(i).toFixed(3)}`;
  // which way the stone looks at each corner, all its faces there together
  const ways = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) ways.set(key(i), (ways.get(key(i)) ?? new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(n, i)));
  for (const way of ways.values()) way.normalize();
  const corner = (i: number) => {
    const [at, way] = [new THREE.Vector3().fromBufferAttribute(p, i), ways.get(key(i))!];
    return { at, way, much: way.y - than + (Math.sin(at.x * 3.1 + at.z * 1.7) + Math.sin(at.z * 4.3 - at.x * 2.3 + 1)) * 0.5 * WANDERS };
  };
  type Corner = ReturnType<typeof corner>;
  const pos: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const three = [0, 1, 2].map((k) => corner(i + k));
    // what's left of the triangle where there's moss
    const left = three.flatMap((a, k): Corner[] => {
      const b = three[(k + 1) % 3];
      const t = a.much / (a.much - b.much);
      const edge = a.much > 0 !== b.much > 0 ? [{ at: a.at.clone().lerp(b.at, t), way: a.way.clone().lerp(b.way, t), much: 0 }] : [];
      return a.much > 0 ? [a, ...edge] : edge;
    });
    for (let k = 2; k < left.length; k++)
      for (const { at, way, much } of [left[0], left[k - 1], left[k]]) pos.push(...at.clone().addScaledVector(way, Math.min(MOSS_M[1], MOSS_M[0] + much * 0.2)).toArray());
  }
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return fitted(out);
}

/** Any shape as rough stone. With `moss` (0…1), that grows on what faces up: the more of it, the steeper it still does. None does in the snow. */
export function hewn(k: Kit, shape: Shape, color: Col, { x = 0, y = 0, z = 0, ...at }: Xf, moss = 0, mossy = facingUp) {
  let own: THREE.BufferGeometry | undefined;
  const g = () => (own ??= turned(made(shape), at));
  k.cover('rock', g, lit({ of: 'rock', color }), { x, y, z });
  if (moss && !k.snowy?.(...k.point(x, y, z).toArray())) k.cover('leaves', () => mossy(g(), 1 - moss), lit({ of: 'leaves', color: MOSS }), { x, y, z });
}

/** A boulder, sx × sy × sz round its middle. Where it lies decides its shape. `fine`: it's a large one right by the road. */
export function boulder(k: Kit, color: Col, at: Xf, moss = 0, fine = false) {
  const spot = Math.abs(Math.round((at.x ?? 0) * 13 + (at.z ?? 0) * 7));
  hewn(k, () => boulders(fine ? CUTS.fine : undefined)[spot % SHAPES], color, at, moss, fine ? mossOver : facingUp);
}

/** A standing stone or a lintel, w × h × d on y = 0: split from the rock, narrower at the top by `taper`, its edges worn round. */
export function monolith(k: Kit, color: Col, [w, h, d]: [number, number, number], at: Xf, { taper = 0.16, moss = 0.12 } = {}) {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, h > w ? 5 : 2, 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const edges = [x, y, z].filter((c) => Math.abs(c) > 0.49).length;
    const k = (1 - taper * (y + 0.5)) * (edges > 1 ? 0.93 : 1);
    p.setXYZ(i, x * k, edges > 1 ? y * 0.985 : y, z * k);
  }
  g.translate(0, 0.5, 0);
  roughen(g, Math.abs(Math.round((at.x ?? 0) * 13 + (at.z ?? 0) * 7)) % 40, 0.09);
  hewn(k, g, color, { ...at, sx: w, sy: h, sz: d }, moss);
}

/** what the stones scattered over a whole route are drawn with: one shape 2 m across, colored for each */
export function scatteredStones(count: number, low: boolean) {
  const g = low ? ROCK.clone().scale(2, 2, 2) : boulders()[2].clone().scale(2, 2, 2);
  // most are a little larger than that
  return new THREE.InstancedMesh(fitted(g.scale(1.4, 1.4, 1.4)).scale(1 / 1.4, 1 / 1.4, 1 / 1.4), clad('rock', false), count);
}

/** The same for those in the snow, and what lies on them, which has them all the same way up. */
export function snowedStones(count: number) {
  const k = new Kit();
  k.snowy = () => true;
  hewn(k, boulders()[2], '#ffffff', { sx: 2, sy: 2, sz: 2 });
  const stone = k.build(new THREE.MeshLambertMaterial())!;
  return [stone, ...stone.children].map((m) => new THREE.InstancedMesh((m as THREE.Mesh).geometry, (m as THREE.Mesh).material, count));
}
