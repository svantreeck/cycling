/** By the road over the top: banks of plowed snow, what the wind blows from them on to the road, and tall poles to find the edge by. */
import * as THREE from 'three/webgpu';
import { ready } from '../book';
import { crowdZones } from '../landmarkPlan';
import { snowiness } from '../looks';
import { smooth, type Terrain } from '../terrain';
import type { EmberLand } from './land';
import { lies } from '../effects';
import { CYL8, Kit } from '../kit';
import { POST_CLEAR_M } from '../gates';
import { cover } from '../groundCover';
import { onTop, ROAD_HALF, ROAD_UP_M } from '../roadSurface';
import { extend } from '../shaders';
import { gatesFor } from '../signs';
import { snowAt } from '../snowline';
import { stretches } from '../stretches';
import { abs, attribute, clamp, diffuseColor, exp, max, mix, positionWorld, smoothstep, varying, vec2, type Val } from '../tsl';
import { routeAt, type Route } from '../../game/routes';
import type { DoorPath } from '../pathPlan';
import type { Line } from '../sweep';
import type { EmberStage } from './stage';
import { byWall } from './switchbacks';

/** across the bank, which begins behind the milestones: how far from the middle of the road, and how high of its full height. Both its edges are in the ground, this deep (m) */
const ACROSS: [number, number][] = [[4.9, 0], [5.12, 0.3], [5.5, 0.7], [6, 0.95], [6.7, 1], [7.6, 0.74], [8.7, 0.32], [10.1, 0]];
const UNDER_M = 0.65;
const STEP_M = 2.5;
const HIGH_M = 1.15;
/** it comes up out of the ground over this far, from where it has to stop for something (m) */
const EASE_M = 18;
const POLE_M = 25;

/** by a path to a door there's a gap in the bank, so wide each way, and the snow is up to its height again over this far (m) */
const GAP_M = 1.8;
const GAP_EASE_M = 4;
/** and it's kept low in front of the building, to this share of its height, so far each way (m) */
const LOW = 0.4;
const LOW_M = 11;
const LOW_EASE_M = 9;

/** how far up the road is at d between its lowest point (0) and its highest (1) */
const climbed = (route: Route, d: number) => (routeAt(route, d).y - route.minY) / (route.maxY - route.minY);

/** how high the banks are along the road, 0…1 */
export function bankShare(route: Route, ember: EmberLand) {
  // none in front of the crowds, the gates' posts, the walls, or in the middle of the village
  const open = [...crowdZones(route), ...gatesFor(route).map((g) => [g.d - POST_CLEAR_M - 1, g.d + POST_CLEAR_M + 1]), [ember.villageD - 165, ember.villageD + 175]];
  return (d: number) => {
    if (byWall(d)) return 0;
    // not till there's a good covering on the ground
    let s = smooth((snowiness(climbed(route, d)) - 0.5) / 0.4);
    for (const [a, b] of open) s *= smooth(Math.max(a - d, d - b) / EASE_M);
    return s;
  };
}

/** the snow of a bank: the ground's, but crumbled where the plow has cut it */
function plowed() {
  return extend(new THREE.MeshLambertMaterial(), 'plowed snow', {
    colored() {
      const at = positionWorld;
      const lay = varying(attribute('lay', 'vec2'));
      const broken = smoothstep(5.7, 6.8, abs(lay.x)).oneMinus();
      // what sticks out of it is light on top and dark below
      const spot = vec2(lay.y.div(7.5), at.y.div(5.2)).toVar();
      const stands = cover(spot).a.sub(cover(spot.add(vec2(0.003, 0.02))).a);
      const lumps = clamp(stands.mul(1.5).add(cover(spot.mul(2.6)).b.sub(0.5).mul(0.16)), -0.3, 0.1);
      diffuseColor.rgb.assign(snowAt(at.xz, cover(at.xz.div(4.3))).mul(lumps.mul(broken).add(1)));
    },
  });
}

/** how far from the middle of the road its corners are (m): the last are on the ground beside it, under the bank */
const STRIP = [1.3, 2.4, ROAD_HALF, 4.6, 5.7];
/** it lies this far over the road and its white lines, and over what's beside it (m) */
const STRIP_UP_M = ROAD_UP_M + 0.012;
const BESIDE_UP_M = 0.02;

/** Snow blown on to the road: `lay` says how far across and along it a corner is (m), and `deep` how snowy it is there (0…1). */
function blown() {
  const mat = lies(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, ...onTop(2) }));
  return extend(mat, 'blown snow', {
    colored() {
      const at = positionWorld;
      const lay = varying(attribute('lay', 'vec2')).toVar();
      const deep = varying(attribute('deep', 'float')).toVar();
      const out = abs(lay.x).toVar();
      const stones = cover(at.xz.div(1.9)).toVar();
      // tongues of it lie the way the wind blows, aslant over the road
      const wind = vec2(lay.x.mul(0.91).sub(lay.y.mul(0.41)).div(6.4), lay.x.mul(0.41).add(lay.y.mul(0.91)).div(36));
      const tongue = smoothstep(0.34, 0.74, cover(wind).a).toVar();
      // where there's little of it that's all there is, and nothing between them
      const from = mix(mix(5.4, 3.62, deep), mix(3.75, 1.75, deep), tongue).toVar();
      const inside = out.sub(from).toVar();
      // it lies between the stones of the road first, and less where wheels run
      const track: Val = out.sub(2.45).div(0.35);
      const white = smoothstep(-0.2, 0.3, inside.add(stones.g.sub(0.5).mul(-0.5)).add(stones.a.sub(0.5).mul(0.6)).sub(exp(track.mul(track).negate()).mul(0.18))).toVar();
      const frost = smoothstep(-1.1, 0.25, inside).mul(smoothstep(0.62, 0.3, stones.g)).mul(0.3).mul(deep);
      diffuseColor.rgb.assign(snowAt(at.xz, cover(at.xz.div(4.3))));
      // it thins out toward the middle, and is ragged on the outside too, where that isn't in the snow
      const ends = smoothstep(STRIP[0], STRIP[0] + 0.45, out).mul(smoothstep(STRIP[3] + 0.35, STRIP[4] - 0.15, out.add(stones.a.sub(0.5).mul(1.1)).add(tongue.oneMinus().mul(0.5))).oneMinus()).mul(smoothstep(STRIP[4] - 0.3, STRIP[4], out).oneMinus());
      diffuseColor.a.assign(max(white.mul(0.985), frost).mul(ends).mul(smoothstep(0, 0.12, deep)));
    },
  });
}

/**
 * Strips along both sides of the road, with a corner at each of these distances `across` from its middle (m). They have a
 * row of those at each spot along it where there's a `share` of it, or right next to one: `row` says where they are.
 */
function strips(across: number[], spots: (side: number) => number[], share: (d: number, side: number) => number, row: (d: number, side: number, share: number) => (l: number, k: number) => THREE.Vector3) {
  const [pos, lay, deep, idx]: number[][] = [[], [], [], []];
  const each = across.length;
  for (const side of [-1, 1]) {
    const ds = spots(side);
    const shares = ds.map((d) => share(d, side));
    let joined = false;
    ds.forEach((d, i) => {
      const any = !!(shares[i] || shares[i - 1] || shares[i + 1]);
      if (any) {
        const here = lay.length / 2;
        const at = row(d, side, shares[i]);
        across.forEach((l, k) => {
          pos.push(...at(l, k));
          lay.push(side * l, d);
          deep.push(shares[i]);
        });
        for (let k = 0; joined && k + 1 < each; k++) {
          const [a, b, c, e] = [here - each + k, here - each + k + 1, here + k, here + k + 1];
          idx.push(...(side > 0 ? [a, b, c, b, e, c] : [a, c, b, b, c, e]));
        }
      }
      joined = any;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(lay, 2));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
  g.setIndex(idx);
  return g;
}

/** What the wind blows on to the road: along both its edges, as far as there's snow on the ground. */
export function blownSnow(route: Route, terrain: Terrain) {
  const ds = Array.from({ length: Math.round(route.lengthM / route.stepM) + 1 }, (_, i) => i * route.stepM);
  const g = strips(STRIP, () => ds, (d) => smooth((snowiness(climbed(route, d)) - 0.35) / 0.5), (d, side) => {
    const end = terrain.vergeEnd(d, side);
    const p = routeAt(route, d);
    return (l) => {
      const y = l > ROAD_HALF ? Math.min(p.y + STRIP_UP_M, terrain.vergeAt(d, side * l, end) + BESIDE_UP_M) : p.y + STRIP_UP_M;
      return new THREE.Vector3(p.x - p.dz * l * side, y, p.z + p.dx * l * side);
    };
  });
  const up = new Float32Array(g.getAttribute('position').count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0));
  return g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
}

/** smooth lumps along a road, about -1…1, each some 6 to 15 m long */
const lumpy = (d: number, side: number) => 0.55 * Math.sin(d * 0.43 + side * 2.1 + 1.7 * Math.sin(d * 0.071)) + 0.45 * Math.sin(d * 1.03 + side * 0.7 + 2.3 * Math.sin(d * 0.19 + 1));

/** The snow the plows have pushed aside, with a way through it to every path. */
export function snowbanks(route: Route, terrain: Terrain, share: (d: number) => number, paths: DoorPath[]) {
  const [left, right] = [-1, 1].map((side) => paths.filter((p) => p.side === side).map((p) => p.d));
  const gaps = (side: number) => (side < 0 ? left : right);
  const n = Math.floor(route.lengthM / STEP_M);
  const spots = (side: number) => {
    // closer together by a gap, for its sides
    const ds = Array.from({ length: n + 1 }, (_, i) => i * STEP_M).filter((d) => gaps(side).every((g) => Math.abs(d - g) > GAP_M + GAP_EASE_M));
    for (const g of gaps(side)) for (const out of [GAP_M, GAP_M + 0.5, GAP_M + 1.2, GAP_M + GAP_EASE_M]) ds.push(g - out, g + out);
    return ds.sort((a, b) => a - b);
  };
  const high = (d: number, side: number) =>
    gaps(side).reduce((s, g) => {
      const off = Math.abs(d - g);
      return s * smooth((off - GAP_M) / GAP_EASE_M) * (LOW + (1 - LOW) * smooth((off - LOW_M) / LOW_EASE_M));
    }, share(d));
  const g = strips(ACROSS.map(([l]) => l), spots, high, (d, side, s) => {
    const end = terrain.vergeEnd(d, side);
    const p = routeAt(route, d);
    return (l, k) => {
      // the foot of it keeps to a line, and the crest wanders
      const out = l + (k < 2 ? 0.06 : 0.24) * lumpy(d * 0.8 + k * 1.3, side * 3);
      const under = terrain.vergeAt(d, side * out, end) - UNDER_M;
      const h = ACROSS[k][1];
      // it grows out of the ground, up from the road
      const top = p.y + h * HIGH_M * (1 + 0.24 * lumpy(d, side) + 0.13 * lumpy(d * 1.6 + k * 2.3, side * 5));
      return new THREE.Vector3(p.x - p.dz * out * side, h ? under + Math.max(0, top - under) * s : under, p.z + p.dx * out * side);
    };
  });
  return softly(g);
}

/** Light gets into snow, and comes back out of it: no side of it is as dark as it would be on stone. */
function softly(g: THREE.BufferGeometry) {
  g.deleteAttribute('deep').computeVertexNormals();
  const way = g.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < way.count; i++) way.setXYZ(i, ...v.fromBufferAttribute(way, i).setY(v.y + 0.55).normalize().toArray());
  return g;
}

/** across a heap beside a path: how far from the middle of that, and how high (m), with both its edges in the ground, this deep; and rows of those this far apart along it */
const HEAP: [number, number][] = [[1, 0], [1.12, 0.15], [1.32, 0.35], [1.62, 0.45], [2, 0.3], [2.5, 0]];
const HEAP_UNDER_M = 0.3;
const HEAP_STEP_M = 0.6;
/** it comes up out of the snow at one end, and goes back into it at the other, over this far (m) */
const HEAP_EASE_M = 2.4;

/** What was dug out of a path, in a heap along each side of it from s `from` to `to`; `over` is how high the ground is somewhere. */
export function heaps(from: number, to: number, at: Line['at'], over: (x: number, z: number) => number) {
  const n = Math.max(2, Math.ceil((to - from) / HEAP_STEP_M));
  const spots = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const g = strips(HEAP.map(([l]) => l), () => spots, (s) => smooth(Math.min(s - from, to - s) / HEAP_EASE_M), (s, side, share) => {
    const p = at(s);
    return (l, k) => {
      const out = l + 0.07 * lumpy(s * 4 + k * 1.3, side * 3);
      const [x, z] = [p.x - p.dz * out * side, p.z + p.dx * out * side];
      const high = HEAP[k][1] && (HEAP_UNDER_M + HEAP[k][1] * (1 + 0.24 * lumpy(s * 3.2, side) + 0.13 * lumpy(s * 5 + k * 2.3, side * 5))) * share;
      return new THREE.Vector3(x, over(x, z) - HEAP_UNDER_M + high, z);
    };
  });
  return new THREE.Mesh(softly(g), plowed());
}

/** across a snowmobile trail: two grooves where the skis and the track run, and a heap along each side (as above) */
const TRAIL: [number, number][] = [[-3.4, 0], [-2.8, 0.52], [-2.25, 0.7], [-1.8, 0.5], [-1.45, 0.36], [-0.7, 0.31], [0, 0.37], [0.7, 0.31], [1.45, 0.36], [1.8, 0.5], [2.25, 0.7], [2.8, 0.52], [3.4, 0]];

/**
 * A trail that goes round and round, `long` once round. `over` is how high the ground is somewhere, and `heaped` how much
 * of the heap there is along it, 0…1: on its left (-1) or right (1).
 */
export function trodden(long: number, at: Line['at'], over: (x: number, z: number) => number, heaped: (s: number, side: number) => number) {
  const n = Math.round(long / HEAP_STEP_M);
  const each = TRAIL.length;
  const [pos, lay, idx]: number[][] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    const s = (long * i) / n;
    const p = at(s);
    TRAIL.forEach(([l, up], k) => {
      // as uneven where it ends as where it begins
      const turn = (s / long) * Math.PI * 2;
      const rough = 1 + 0.2 * Math.sin(turn * 9 + k) + 0.14 * Math.sin(turn * 23 + k * 2.1);
      const beside = Math.max(0, (Math.abs(l) - 1.45) / 1.95);
      const heap = beside && up ? 0.33 + (up * rough - 0.33) * heaped(s, Math.sign(l)) : up;
      const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
      // from the trail, which may be a jump, down to the ground beside it
      pos.push(x, p.y + (over(x, z) - p.y) * beside - HEAP_UNDER_M + heap, z);
      lay.push(l, s);
      if (i && k) idx.push((i - 1) * each + k - 1, (i - 1) * each + k, i * each + k - 1, (i - 1) * each + k, i * each + k, i * each + k - 1);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(lay, 2));
  g.setIndex(idx);
  softly(g);
  // no seam where its end meets its start
  const way = g.getAttribute('normal');
  for (let k = 0; k < each; k++) {
    const v = new THREE.Vector3().fromBufferAttribute(way, k).add(new THREE.Vector3().fromBufferAttribute(way, n * each + k)).normalize();
    for (const i of [k, n * each + k]) way.setXYZ(i, v.x, v.y, v.z);
  }
  return new THREE.Mesh(g, plowed());
}

export function buildSnowbanks(stage: EmberStage) {
  const { route, ember, terrain, paths } = stage.o;
  const share = bankShare(route, ember);
  const put = (name: string, strip: () => THREE.BufferGeometry, mat: THREE.Material, order = 0) => {
    for (const part of ready(name, () => stretches(strip(), route.lengthM))) {
      const mesh = new THREE.Mesh(part, mat);
      mesh.renderOrder = order;
      stage.put(mesh, { casts: !order });
    }
  };
  put('snowbanks', () => snowbanks(route, terrain, share, paths), plowed());
  // under what's painted on the road for the ride
  put('blown snow', () => blownSnow(route, terrain), blown(), -2);

  const poles: THREE.Matrix4[] = [];
  for (let d = 0; d < route.lengthM; d += POLE_M) {
    if (share(d) < 0.2) continue;
    for (const side of [-1, 1]) {
      if (paths.some((o) => o.side === side && Math.abs(o.d - d) < GAP_M + 1)) continue;
      const p = stage.side(d, side * 5);
      poles.push(new THREE.Matrix4().makeTranslation(p.x, p.y - 0.4, p.z));
    }
  }
  const pole = new Kit();
  for (let i = 0; i < 6; i++) pole.add(CYL8, i % 2 ? '#22242c' : '#ff8a2b', { y: i * 0.55, sx: 0.11, sy: 0.55, sz: 0.11 });
  stage.many(pole, poles);
}
