/** By the road over the top: banks of plowed snow, and tall poles to find the edge by. */
import * as THREE from 'three';
import { crowdZones } from '../landmarkPlan';
import { snowiness } from '../looks';
import { smooth } from '../terrain';
import { CYL8, Kit, rng } from '../kit';
import { POST_CLEAR_M } from '../gates';
import { gatesFor } from '../signs';
import { SNOW } from '../snowline';
import { Sweep, type Place } from '../sweep';
import { routeAt } from '../../game/routes';
import type { EmberStage } from './stage';
import { byWall } from './switchbacks';

/** across the bank: how far from the middle of the road, and how high of its full height */
const ACROSS: [number, number][] = [[4.95, -0.1], [5.25, 0.62], [5.9, 1], [6.7, 0.92], [8, 0.35], [9.6, -0.5]];
const STEP_M = 2.5;
const HIGH_M = 1.15;
const POLE_M = 25;

export function buildSnowbanks(stage: EmberStage) {
  const { route, ember, ground } = stage.o;
  const rand = rng(587);
  const up = (d: number) => (routeAt(route, d).y - route.minY) / (route.maxY - route.minY);
  // none in front of the crowds, the gates' posts, the walls, or in the middle of the village
  const open = [...crowdZones(route), ...gatesFor(route).map((g) => [g.d - POST_CLEAR_M - 1, g.d + POST_CLEAR_M + 1]), [ember.villageD - 165, ember.villageD + 175]];
  const share = (d: number) => {
    // not till there's a good covering on the ground
    let s = smooth((snowiness(up(d)) - 0.5) / 0.4);
    for (const [a, b] of open) s *= Math.min(1, Math.max(0, Math.max(a - d, d - b) / 9));
    return s;
  };
  const sweep = new Sweep({ at: (d) => routeAt(route, d) });
  const [white, shade] = [new THREE.Color(SNOW), new THREE.Color('#c9d8f2')];
  const n = Math.floor(route.lengthM / STEP_M);
  for (const side of [-1, 1]) {
    let last: Place[] | null = null;
    for (let i = 0; i <= n; i++) {
      const d = i * STEP_M;
      const s = byWall(d) ? 0 : share(d);
      if (s < 0.06) {
        last = null;
        continue;
      }
      const lump = 0.75 + rand() * 0.5;
      const row = ACROSS.map(([l, h]) => {
        const p = sweep.point(d, side * (l + (rand() - 0.5) * 0.25), routeAt(route, d).y);
        const base = Math.min(p.y, Math.max(p.y - 1.2, ground(p.x, p.z)));
        // both edges go under the ground
        p.y = h < 0 ? base - 0.35 : p.y + h * HIGH_M * s * lump - 0.25 * (1 - s);
        return p;
      });
      if (last) for (let j = 0; j + 1 < row.length; j++) sweep.face(last[j], row[j], last[j + 1], row[j + 1], { of: 'snow', color: white.clone().lerp(shade, rand() * 0.25) });
      last = row;
    }
  }
  stage.put(sweep.build(stage.solid));

  const poles: THREE.Matrix4[] = [];
  for (let d = 0; d < route.lengthM; d += POLE_M) {
    if (share(d) < 0.2) continue;
    for (const side of [-1, 1]) {
      const p = stage.side(d, side * 5);
      poles.push(new THREE.Matrix4().makeTranslation(p.x, p.y - 0.4, p.z));
    }
  }
  const pole = new Kit();
  for (let i = 0; i < 6; i++) pole.add(CYL8, i % 2 ? '#22242c' : '#ff8a2b', { y: i * 0.55, sx: 0.11, sy: 0.55, sz: 0.11 });
  stage.many(pole, poles);
}
