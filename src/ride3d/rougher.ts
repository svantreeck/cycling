/** Simpler stand-ins for the shapes small things are put together from, for when those are only a few pixels big. */
import * as THREE from 'three/webgpu';

/** instead of any ball, and as big as one looks */
const LUMP = new THREE.OctahedronGeometry(0.57, 0);
/** a piece of something round has a side for this much of the turn at most, or it would cut through what's under it (radians) */
const SIDE = 0.65;
const made = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** With half as many sides and rings, if it's one of those that have them: anything else is as it was. */
export function rougher(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let r = made.get(g);
  if (!r) made.set(g, (r = simplify(g)));
  return r;
}

function simplify(g: THREE.BufferGeometry) {
  if (g instanceof THREE.PolyhedronGeometry) return LUMP;
  if (g instanceof THREE.LatheGeometry) {
    const { points, segments, phiLength } = g.parameters;
    const round = phiLength > Math.PI * 2 - 1e-3;
    return thinned(g, some(segments, round ? segments / 2 : phiLength / SIDE), some(points.length - 1, (points.length - 1) / 2), false);
  }
  if (g instanceof THREE.TorusGeometry) {
    const { radialSegments, tubularSegments } = g.parameters;
    return thinned(g, some(radialSegments, 3), some(tubularSegments, tubularSegments / 2), true);
  }
  return g;
}

/** which of the lines 0…n to keep to have about `k` steps between them */
function some(n: number, k: number) {
  const steps = Math.min(n, Math.max(1, Math.ceil(k - 0.01)));
  return Array.from({ length: steps + 1 }, (_, i) => Math.round((i * n) / steps));
}

/** A grid of points, lines of so many each, with only `lines` and `along` them left. */
function thinned(g: THREE.BufferGeometry, lines: number[], along: number[], flip: boolean) {
  const each = along[along.length - 1] + 1;
  const kept = lines.flatMap((a) => along.map((b) => a * each + b));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const from = g.getAttribute(name);
    out.setAttribute(name, new THREE.Float32BufferAttribute(kept.flatMap((i) => [from.getX(i), from.getY(i), from.getZ(i)]), 3));
  }
  const index: number[] = [];
  const n = along.length;
  for (let i = 0; i + 1 < lines.length; i++)
    for (let j = 0; j + 1 < n; j++) {
      const [a, b, c, d] = [i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1];
      index.push(...(flip ? [a, d, b, c, b, d] : [a, b, d, c, d, b]));
    }
  return out.setIndex(index);
}
