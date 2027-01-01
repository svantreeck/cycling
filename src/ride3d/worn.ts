/** Ground worn bare by feet, such as round a campfire: earth that lies on the land as it's drawn, ragged where the grass begins. */
import * as THREE from 'three/webgpu';
import { carvingLive } from './carved';
import { lies } from './effects';
import { cover, FEET_SEEN_M, NEAR_M, trampled } from './groundCover';
import type { Point } from './pathPlan';
import { onTop } from './roadSurface';
import { extend } from './shaders';
import type { Slope } from './slopes';
import { attribute, diffuseColor, mix, paint, positionWorld, smoothstep, turned, varying, type Val } from './tsl';
import { risesBy, steepIn, uneven } from './uneven';

export interface Worn {
  /** trodden all over, this far round a spot (m) */
  rounds: (Point & { r: number })[];
  /** and along the ways between these, half as wide as this (m) */
  ways?: { from: Point; to: Point; half: number }[];
  /** a fire, whose soot and ashes lie this far round it (m) */
  fire?: Point & { r: number };
}

/** it's drawn in squares of this size (m), this far over the land */
const STEP_M = 0.7;
const UP_M = 0.03;
/** the grass comes in this much further than its edge, or stays away as much (m) */
const RAGGED_M = 1.1;

/** how far inside the edge of what's worn a place is, or outside when it's less than 0 (m) */
export function wornAt({ rounds, ways = [] }: Worn, x: number, z: number) {
  const inRound = rounds.map((o) => o.r - Math.hypot(o.x - x, o.z - z));
  const inWay = ways.map(({ from, to, half }) => {
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz)));
    return half - Math.hypot(from.x + dx * t - x, from.z + dz * t - z);
  });
  return Math.max(...inRound, ...inWay);
}

/** Its shape: squares on the land wherever some of it may be worn. */
export function wornShape(worn: Worn, heightAt: (x: number, z: number) => number, slopeAt: (x: number, z: number) => Slope) {
  const ends = [...worn.rounds, ...(worn.ways ?? []).flatMap(({ from, to, half }) => [from, to].map((o) => ({ ...o, r: half })))];
  const span = (k: 'x' | 'z') => {
    const [from, to] = [Math.min(...ends.map((o) => o[k] - o.r)), Math.max(...ends.map((o) => o[k] + o.r))];
    const n = Math.ceil((to - from + 2 * RAGGED_M) / STEP_M);
    return Array.from({ length: n + 1 }, (_, i) => from - RAGGED_M + i * STEP_M);
  };
  const [xs, zs] = [span('x'), span('z')];
  const inside = zs.map((z) => xs.map((x) => wornAt(worn, x, z)));
  const [pos, way, lay, idx]: number[][] = [[], [], [], []];
  const known = new Map<number, number>();
  const corner = (i: number, j: number) => {
    const key = j * xs.length + i;
    let n = known.get(key);
    if (n === undefined) {
      known.set(key, (n = known.size));
      const [x, z] = [xs[i], zs[j]];
      const slope = slopeAt(x, z);
      const long = Math.hypot(slope.x, 1, slope.z);
      pos.push(x, heightAt(x, z) + UP_M, z);
      way.push(-slope.x / long, 1 / long, -slope.z / long);
      lay.push(inside[j][i], worn.fire ? Math.hypot(worn.fire.x - x, worn.fire.z - z) / worn.fire.r : 9);
    }
    return n;
  };
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      if (Math.max(inside[j][i], inside[j][i + 1], inside[j + 1][i], inside[j + 1][i + 1]) < -RAGGED_M) continue;
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
      // split like the land's own squares
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('worn', new THREE.Float32BufferAttribute(lay, 2));
  g.setIndex(idx);
  return g;
}

/** it's flat, so from afar it looks this small for how far it reaches */
const FLAT = 0.1;

/** A patch of it, of earth in some color. */
export function wornPatch(worn: Worn, earth: THREE.Material, heightAt: (x: number, z: number) => number, slopeAt: (x: number, z: number) => Slope, shaded: boolean) {
  const g = wornShape(worn, heightAt, slopeAt);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, earth);
  mesh.userData.each = FLAT * g.boundingSphere!.radius;
  mesh.receiveShadow = shaded;
  // before anything else that's seen through, such as smoke and pools of light
  mesh.renderOrder = -2;
  return mesh;
}

/** how far its stones and clods stand out (m) */
const LUMPS_M = 0.02;
const DUST = '#cbb58a';
const SOOT = '#4a443e';
/** Trodden earth in this color. */
export function wornEarth(earth: string) {
  return extend(uneven(lies(new THREE.MeshLambertMaterial({ color: earth, transparent: true, depthWrite: false, ...onTop(1) }))), 'worn earth', {
    colored() {
      const at = positionWorld;
      const lay = varying(attribute('worn', 'vec2')).toVar();
      const near = cover(at.xz.div(NEAR_M)).toVar();
      const wide = cover(turned(at.xz, 0.8, 0.6, -0.6, 0.8).div(11)).toVar();
      const tuft: Val = near.r.sub(0.5);
      const inside = lay.x.add(wide.a.sub(0.5).mul(1.5)).add(near.a.sub(0.5).mul(0.9)).sub(tuft.mul(0.7)).toVar();
      // small stones in it, and hollows that are darker, as they stay damp
      const grit = near.b.sub(0.5).mul(0.75).add(near.g.sub(0.5).mul(0.3)).add(wide.a.sub(0.5).mul(0.35)).add(1);
      const soot = smoothstep(0.45, 1, lay.y.add(near.a.sub(0.5).mul(0.7))).oneMinus();
      if (carvingLive.on) {
        const high = (of: Val): Val => of.b.mul(0.65).add(of.g.mul(0.35));
        risesBy(steepIn((by) => high(cover(at.xz.add(by).div(NEAR_M))), high(near), 0.016).mul(LUMPS_M).add(trampled(at).mul(1.25)).mul(smoothstep(0.1, 0.6, inside)), FEET_SEEN_M);
      }
      const dry = mix(diffuseColor.rgb, paint(DUST), 0.3);
      diffuseColor.rgb.assign(mix(dry.mul(grit), paint(SOOT).mul(near.b.sub(0.5).mul(0.9).add(1)), soot.mul(0.75)));
      diffuseColor.a.assign(smoothstep(-0.1, 0.55, inside).mul(0.96));
    },
  });
}
