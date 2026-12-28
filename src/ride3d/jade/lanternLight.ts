/**
 * The light that lanterns on lines over the street cast on it, for graphics that don't light things up by lamps
 * (lampLight.ts): a pool of color under each. It's worked out once, as a picture of what falls under one line, and laid
 * over the street, where it shows the most on what's dark. That takes one draw for all of them.
 */
import * as THREE from 'three/webgpu';
import type { JadeStage } from './stage';

/** the picture is this many pixels along the street and across it */
const [ALONG, ACROSS] = [32, 160];
/** and it covers this much of the street each way from the middle of a line (m) */
const [HALF_ALONG_M, HALF_ACROSS_M] = [2.8, 11];
/** a pool is round, and ends this far out, in the next one (m) */
const POOL_M = 2.6;
/** right under a lantern there's this much of its color */
const BRIGHT = 0.12;
/** so that it's in front of what it lies on (m) */
const OVER_M = 0.02;

export interface Lantern {
  /** how far across the street it hangs (m) */
  z: number;
  /** of its light */
  color: string;
}
/** a strip of the street, from z0 to z1 across it, at the height y (m) */
export interface Strip {
  z0: number;
  z1: number;
  y: number;
}

/** How much light falls so far along the street from a line of lanterns, and so far across it. */
export function lightUnder(lanterns: Lantern[], x: number, z: number) {
  const sum = new THREE.Color(0, 0, 0);
  for (const l of lanterns) {
    const out = Math.min(1, Math.hypot(x, z - l.z) / POOL_M);
    sum.add(new THREE.Color(l.color).multiplyScalar((1 - out ** 2) ** 2));
  }
  return sum;
}

/** A picture of it, and how much brighter than that the light is. */
function pictureOf(lanterns: Lantern[]) {
  const all = Array.from({ length: ALONG * ACROSS }, (_, i) => {
    const [u, v] = [((i % ALONG) + 0.5) / ALONG, (Math.floor(i / ALONG) + 0.5) / ACROSS];
    return lightUnder(lanterns, (u * 2 - 1) * HALF_ALONG_M, (v * 2 - 1) * HALF_ACROSS_M);
  });
  const most = Math.max(...all.flatMap((c) => [c.r, c.g, c.b]));
  const map = new THREE.DataTexture(Uint8Array.from(all.flatMap((c) => [c.r, c.g, c.b, most].map((x) => Math.round((x / most) * 255)))), ALONG, ACROSS);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, most };
}

/** The light under every one of the `lines`, by where each hangs along the street, on all its strips. Every other line is like the first in a mirror. */
export function lanternLight(stage: JadeStage, lines: number[], lanterns: Lantern[], strips: Strip[]) {
  const [pos, uv, idx]: number[][] = [[], [], []];
  for (const [i, x] of lines.entries())
    for (const { z0, z1, y } of strips) {
      const n = pos.length / 3;
      for (const z of [z0, z1])
        for (const s of [-1, 1]) {
          pos.push(x + s * HALF_ALONG_M, y + OVER_M, z);
          uv.push((s + 1) / 2, ((i % 2 ? -z : z) / HALF_ACROSS_M + 1) / 2);
        }
      idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const { map, most } = pictureOf(lanterns);
  stage.keep(map);
  const mat = new THREE.MeshBasicMaterial({
    map,
    color: new THREE.Color().setScalar(most * BRIGHT),
    side: THREE.DoubleSide,
    fog: false,
    transparent: true,
    depthWrite: false,
    // the brighter it is already the less is added, so that no paint gets past white and glows; its alpha tells the effects something (effects.ts)
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneMinusDstColorFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(g, mat);
  // under what's painted on the road as you ride (roadPaint.ts)
  mesh.renderOrder = -2;
  return mesh;
}
