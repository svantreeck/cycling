/** Boulders, standing stones and fallen blocks: rough shapes with the grain of stone on them, and moss where they face the sky. */
import * as THREE from 'three/webgpu';
import { clad, lit } from './coverings';
import { Kit, ROCK, rng, type Col, type Xf } from './kit';
import { fitted } from './walls';

/** how many shapes of boulder there are: turned every way, no two look alike */
const SHAPES = 7;
/** corners are knocked in or out by up to this share */
const ROUGH = 0.17;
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

let shapes: THREE.BufferGeometry[] | undefined;
/** boulders about 1 m across, round their own middle */
const boulders = () =>
  (shapes ??= Array.from({ length: SHAPES }, (_, i) => {
    const g = roughen(new THREE.IcosahedronGeometry(0.5, 1), i, ROUGH * 1.5);
    g.deleteAttribute('uv');
    return g;
  }));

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

/** Any shape as rough stone. With `moss` (0…1), that grows on what faces up: the more of it, the steeper it still does. None does in the snow. */
export function hewn(k: Kit, shape: THREE.BufferGeometry, color: Col, { x = 0, y = 0, z = 0, ...at }: Xf, moss = 0) {
  const g = turned(shape, at);
  k.cover('rock', g, lit({ of: 'rock', color }), { x, y, z });
  const top = moss && !k.snowy?.(...k.point(x, y, z).toArray()) && facingUp(g, 1 - moss);
  if (top) k.cover('leaves', top, lit({ of: 'leaves', color: MOSS }), { x, y, z });
}

/** A boulder, sx × sy × sz round its middle. Where it lies decides its shape. */
export function boulder(k: Kit, color: Col, at: Xf, moss = 0) {
  const spot = Math.abs(Math.round((at.x ?? 0) * 13 + (at.z ?? 0) * 7));
  hewn(k, boulders()[spot % SHAPES], color, at, moss);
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
