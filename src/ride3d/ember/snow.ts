/** By the road over the top: banks of plowed snow, and tall poles to find the edge by. */
import * as THREE from 'three/webgpu';
import { crowdZones } from '../landmarkPlan';
import { snowiness } from '../looks';
import { smooth } from '../terrain';
import type { EmberLand } from './land';
import { CYL8, Kit, rng } from '../kit';
import { POST_CLEAR_M } from '../gates';
import { gatesFor } from '../signs';
import { SNOW } from '../snowline';
import { Sweep, type Place } from '../sweep';
import { routeAt, type Route } from '../../game/routes';
import type { EmberStage } from './stage';
import { byWall } from './switchbacks';

/** across the bank: how far from the middle of the road, and how high of its full height */
const ACROSS: [number, number][] = [[4.95, -0.1], [5.25, 0.62], [5.9, 1], [6.7, 0.92], [8, 0.35], [9.6, -0.5]];
const STEP_M = 2.5;
const HIGH_M = 1.15;
const POLE_M = 25;

/** by a path to a door there's a gap in the bank, so wide each way, and the snow is up to its height again over this far (m) */
const GAP_M = 1.8;
const GAP_EASE_M = 4;
/** and it's kept low in front of the building, to this share of its height, so far each way (m) */
const LOW = 0.4;
const LOW_M = 11;
const LOW_EASE_M = 9;

/** how high the banks are along the road, 0…1 */
export function bankShare(route: Route, ember: EmberLand) {
  const up = (d: number) => (routeAt(route, d).y - route.minY) / (route.maxY - route.minY);
  // none in front of the crowds, the gates' posts, the walls, or in the middle of the village
  const open = [...crowdZones(route), ...gatesFor(route).map((g) => [g.d - POST_CLEAR_M - 1, g.d + POST_CLEAR_M + 1]), [ember.villageD - 165, ember.villageD + 175]];
  return (d: number) => {
    if (byWall(d)) return 0;
    // not till there's a good covering on the ground
    let s = smooth((snowiness(up(d)) - 0.5) / 0.4);
    for (const [a, b] of open) s *= Math.min(1, Math.max(0, Math.max(a - d, d - b) / 9));
    return s;
  };
}

export function buildSnowbanks(stage: EmberStage) {
  const { route, ember, ground, paths } = stage.o;
  const rand = rng(587);
  const share = bankShare(route, ember);
  const sweep = new Sweep({ at: (d) => routeAt(route, d) });
  const [white, shade] = [new THREE.Color(SNOW), new THREE.Color('#c9d8f2')];
  const n = Math.floor(route.lengthM / STEP_M);
  for (const side of [-1, 1]) {
    let last: Place[] | null = null;
    let bare = true;
    const gaps = paths.filter((p) => p.side === side).map((p) => p.d);
    // closer together by a gap, for its sides
    const spots = Array.from({ length: n + 1 }, (_, i) => i * STEP_M).filter((d) => gaps.every((g) => Math.abs(d - g) > GAP_M + GAP_EASE_M));
    for (const g of gaps) for (const out of [GAP_M, GAP_M + 0.5, GAP_M + 1.2, GAP_M + GAP_EASE_M]) spots.push(g - out, g + out);
    spots.sort((a, b) => a - b);
    for (const d of spots) {
      let s = share(d);
      for (const g of gaps) {
        const off = Math.abs(d - g);
        s *= smooth((off - GAP_M) / GAP_EASE_M) * (LOW + (1 - LOW) * smooth((off - LOW_M) / LOW_EASE_M));
      }
      // where it ends, it goes under the ground
      const none = s < 0.06;
      const lump = 0.75 + rand() * 0.5;
      const row = ACROSS.map(([l, h]) => {
        const p = sweep.point(d, side * (l + (rand() - 0.5) * 0.25), routeAt(route, d).y);
        const base = Math.min(p.y, Math.max(p.y - 1.2, ground(p.x, p.z)));
        // both edges go under the ground
        p.y = h < 0 || none ? base - 0.35 : p.y + h * HIGH_M * s * lump - 0.25 * (1 - s);
        return p;
      });
      if (last && !(none && bare)) for (let j = 0; j + 1 < row.length; j++) sweep.face(last[j], row[j], last[j + 1], row[j + 1], { of: 'snow', color: white.clone().lerp(shade, rand() * 0.25) });
      last = row;
      bare = none;
    }
  }
  stage.put(sweep.build(stage.solid));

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
