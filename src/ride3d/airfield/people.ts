/** Who's at the airfield: some come to fly, some to watch, and some to see you go by. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../../game/routes';
import type { Person } from '../folk';
import { WAIT_M } from '../lake/crossings';
import { ROAD_HALF, ROAD_UP_M } from '../roadSurface';
import type { Terrain } from '../terrain';
import { STANDS, TERMINAL, type Airfield } from './land';
import { PAVED_UP_M } from './pavement';
import { STEP, WING } from './terminal';
import { FENCE, STAIRS_FOOT } from './yard';
import { LINER_DOOR } from './planes';

const CHILD = 0.68;
/** which way someone faces: to the road, out over the field, toward who comes along the road, and the way you ride */
const [ROAD, FIELD, BACK, ON] = [Math.PI / 2, -Math.PI / 2, Math.PI, 0];
/** the way over the road: from here to here (m right of its middle), and how high its bricks lie on the ground */
const WAY = { from: -9.5, to: TERMINAL.l - 3.6, up: 0.07 };

export interface PeopleOpts {
  route: Route;
  terrain: Terrain;
  field: Airfield;
  /** height of the ground as drawn */
  ground: (x: number, z: number) => number;
  /** where a plane stands (scene.ts) */
  liner: THREE.Matrix4;
}

export function peopleAt({ route, terrain, field, ground, liner }: PeopleOpts): Person[] {
  const along = Math.atan2(field.dx, field.dz);
  const spot = (a: number, l: number, up = PAVED_UP_M) => {
    const { x, z } = field.at(a, l);
    return { x, y: ground(x, z) + up, z };
  };
  const stands = (a: number, l: number, way: number, more: Partial<Person> = {}, up?: number): Person => ({ ...spot(a, l, up), ry: along + way, ...more });
  const out: Person[] = [];

  // along the fence: some look out at the planes, and some turn round for you
  const { l } = FENCE;
  out.push(
    stands(62.5, l - 0.6, FIELD - 0.2, {}, 0),
    stands(63.6, l - 0.6, FIELD, { size: CHILD, does: 'jump' }, 0),
    stands(71.2, l - 0.9, ROAD, { does: 'cheer' }, 0),
    stands(81.4, l - 0.6, FIELD + 0.3, { wears: 'cyclist' }, 0),
    stands(93, l - 0.8, ROAD + 0.2, { does: 'cheer', size: 0.95 }, 0),
    stands(94.1, l - 0.8, ROAD, { size: CHILD, does: 'cheer' }, 0),
    stands(103.3, l - 0.6, FIELD, {}, 0),
    stands(116.8, l - 0.7, ROAD - 0.1, { does: 'cheer' }, 0),
    stands(125.4, l - 0.6, FIELD, { size: CHILD, does: 'jump' }, 0),
    stands(126.4, l - 0.6, FIELD - 0.2, {}, 0),
  );
  // on the terrace, over the wings: the front of the terminal is where `a` and `l` are given from
  const roof = (a: number, back: number, more: Partial<Person> = {}): Person => {
    const { x, z } = field.at(TERMINAL.a + a, TERMINAL.l + back);
    const front = field.at(TERMINAL.a, TERMINAL.l);
    return { x, y: ground(front.x, front.z) + WING.roof, z, ry: along + ROAD, does: 'cheer', ...more };
  };
  out.push(roof(-13.2, 1.9), roof(-11.9, 1.8, { size: CHILD }), roof(-8.4, 1.8), roof(8.2, 1.8), roof(10.9, 1.9, { size: 0.94 }), roof(12.2, 1.8), roof(14.9, 3.4, { ry: along + BACK, does: undefined }));

  // going over the road, from the station and to it
  const ups = (from: number, to: number) => Array.from({ length: 34 }, (_, i) => wayAt(from + ((to - from) * i) / 33));
  const wayAt = (at: number) => {
    const { x, z } = field.at(0, at);
    const d = field.d;
    if (Math.abs(at) < ROAD_HALF) return routeAt(route, d).y + ROAD_UP_M;
    return Math.max(ground(x, z), terrain.vergeAt(d, at)) + WAY.up;
  };
  const middle = field.at(0, 0);
  const crossing = (a: number, from: number, to: number, more: Partial<Person>): Person => {
    const [p, q] = [field.at(a, from), field.at(a, to)];
    const before = Math.abs(from) - WAIT_M;
    return { x: p.x, y: wayAt(from), z: p.z, ry: 0, to: { x: q.x, y: wayAt(to), z: q.z }, ups: ups(from, to), yields: { ...middle, from: before - 0.25, to: before + 2 * WAIT_M + 0.25 }, ...more };
  };
  out.push(crossing(-0.55, WAY.from, WAY.to, { wears: 'traveler', speed: 1.05, phase: 3 }), crossing(0.45, WAY.from, WAY.to, { size: 0.94, speed: 1.05, phase: 3 }), crossing(0, WAY.from - 1.2, WAY.to - 1.2, { wears: 'traveler', speed: 0.95, phase: 22 }));

  // by the door, and at the tables
  const step = STEP + 0.02;
  out.push(
    stands(-2.5, TERMINAL.l - 1.9, ROAD + 0.5, { wears: 'traveler' }, step),
    stands(-1.5, TERMINAL.l - 2.3, ROAD + 2.2, { wears: 'pilot' }, step),
    stands(2.4, TERMINAL.l - 2.2, ROAD, { does: 'cheer' }, step),
    stands(-10.5, 24.6, BACK + 1.2, { wears: 'waiter' }),
  );

  // up the stairs and into the airliner, with somebody to see to it that all are there
  const { z } = LINER_DOOR;
  const by = (x: number, dz: number, face: number, more: Partial<Person> = {}): Person => {
    const p = new THREE.Vector3(x, 0, z + dz).applyMatrix4(liner);
    return { x: p.x, y: ground(p.x, p.z) + PAVED_UP_M, z: p.z, ry: along + STANDS.airliner.way + face, ...more };
  };
  // they face the plane, which is to the right of where they stand
  out.push(...[0.5, 1.7, 2.8, 4.1].map((x, i) => by(STAIRS_FOOT + x, (i % 2) * 0.25, -Math.PI / 2, { wears: i % 2 ? undefined : 'traveler', size: i === 2 ? CHILD : 1 })), by(STAIRS_FOOT - 0.1, 1.15, Math.PI / 2 - 0.4, { wears: 'pilot' }), by(1.9, 14.6, Math.PI, { wears: 'marshaller', does: 'cheer' }));

  // those who fly the others, and who mends them
  out.push(stands(93.9, 34, 0.7, { wears: 'pilot' }), stands(95, 35.1, 0.7 + Math.PI, { wears: 'mechanic' }), stands(118.6, 41, 2, { wears: 'pilot' }), stands(120.8, 46.7, BACK, { wears: 'mechanic' }), stands(155.5, 32.6, BACK + 0.4, { wears: 'mechanic', does: 'cheer' }), stands(164.6, 33.6, ON - 0.9, { wears: 'mechanic' }));
  out.push(stands(-69.6, 50.4, 2.2, { wears: 'pilot' }, 0), stands(-74.3, 50, ON, {}, 0));
  return out;
}
