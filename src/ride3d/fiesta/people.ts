/** Who's at the balloon festival: the crews, those who sell something, and everyone who has come to look. */
import type { Person } from '../folk';
import { FAN } from './grounds';
import { ARCH, BLANKETS, FILLING, LAUNCH, LINE, STALLS, STANDING, TETHERED, VAN, type Fiesta } from './land';

const CHILD = 0.66;
/** toward the balloons, their back to the road */
const LOOKS = Math.PI;
const CREW = '#e2453a';

export function peopleAt(fiesta: Fiesta, ground: (x: number, z: number) => number): Person[] {
  const spot = (a: number, l: number, up = 0) => {
    const { x, z } = fiesta.at(a, l);
    return { x, y: ground(x, z) + up, z };
  };
  const stands = (a: number, l: number, way: number, more: Partial<Person> = {}): Person => ({ ...spot(a, l), ry: fiesta.turn(way), ...more });
  const strolls = (from: [a: number, l: number], to: [a: number, l: number], more: Partial<Person> = {}): Person => {
    const n = 12;
    const at = (t: number) => spot(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 0.03);
    return { ...at(0), ry: 0, to: at(1), ups: Array.from({ length: n + 1 }, (_, i) => at(i / n).y), speed: 1, ...more };
  };
  // along the line, in twos and threes
  const watch: [a: number, way: number, more?: Partial<Person>][] = [
    [46.5, 0.1], [47.6, -0.1, { size: CHILD, does: 'jump' }], [48.6, -0.2],
    [57, 0.3, { wears: 'hiker' }], [58, 0.1],
    [70, -0.3, { wears: 'shopper' }], [71, -0.2, { size: CHILD }], [75.5, 0, { does: 'jump', size: CHILD }], [76.6, -0.1],
    [94, -0.2, { wears: 'cyclist' }], [95.2, -0.3, { wears: 'cyclist' }], [102, 0, { size: CHILD, does: 'jump' }], [103, 0.1],
    [121, -0.4], [122, -0.3, { size: CHILD }], [130, 0.1, { wears: 'traveler' }], [131.2, 0.2],
  ];
  return [
    ...watch.map(([a, way, more]) => stands(a, LINE.l - 1.3 - (a % 1), LOOKS + way, more)),
    // on their blankets, and one flat on their back
    ...BLANKETS.flatMap(({ a, l, way }, i): Person[] => [
      stands(a - 0.6, l - 0.2, LOOKS + way + 0.2, { pose: 'sit' }),
      ...(i % 2 ? [stands(a + 0.35, l - 0.45, LOOKS + way - 0.3, { pose: 'sit', size: i === 3 ? CHILD : 1 })] : [stands(a - 0.7, l + 0.62, LOOKS / 2, { pose: 'lie', size: CHILD })]),
    ]),
    // the crews: by each basket that's on the ground, at the fan, and at the mouth it blows into
    ...STANDING.flatMap(({ a, l }, i) => [stands(a - 1.7, l - 0.4, 1.4, { shirt: CREW }), ...(i ? [stands(a + 1.8, l + 0.3, -1.6, { shirt: CREW })] : [])]),
    ...TETHERED.map(({ a, l }) => stands(a - 3.2, l - 2.4, 2.3, { shirt: CREW, does: 'cheer' })),
    stands(LAUNCH.a - 4, LAUNCH.l - 3, 2.4, { shirt: CREW, does: 'cheer' }),
    stands(LAUNCH.a + 4.5, LAUNCH.l - 2, -2.2, { shirt: CREW }),
    stands(FAN.a - 1.5, FAN.l - 0.4, 1.5, { shirt: CREW }),
    stands(FILLING.a + 3.6, FILLING.l - 2.3, LOOKS, { shirt: CREW }),
    stands(FILLING.a + 3.6, FILLING.l + 2.3, 0, { shirt: CREW }),
    // behind each counter, and before it
    ...STALLS.map(({ a, l }, i) => stands(a + 0.4 - i * 0.3, l + 0.35, 0, { wears: i ? 'picker' : 'baker', does: 'cheer' })),
    stands(STALLS[0].a - 0.8, STALLS[0].l - 2.4, LOOKS - 0.2, { size: CHILD }),
    stands(STALLS[0].a - 1.9, STALLS[0].l - 2.6, LOOKS - 0.5, {}),
    stands(STALLS[1].a + 0.5, STALLS[1].l - 2.4, LOOKS + 0.1, { wears: 'cyclist' }),
    stands(STALLS[2].a, STALLS[2].l - 2.5, LOOKS, { size: CHILD, does: 'jump' }),
    stands(VAN.a + 2.6, VAN.l - 3.4, LOOKS + 0.6, { wears: 'cyclist' }),
    // on their way in and out, and up and down behind the stalls
    strolls([ARCH.a - 1, ARCH.l - 3], [ARCH.a - 1, 29], { phase: 4 }),
    strolls([ARCH.a, ARCH.l - 3], [ARCH.a, 29], { phase: 4, size: CHILD }),
    strolls([ARCH.a + 1.4, 28], [ARCH.a + 1.4, ARCH.l - 3], { phase: 11, wears: 'shopper' }),
    strolls([64, 25.2], [108, 25.2], { phase: 20 }),
    strolls([64, 26.2], [108, 26.2], { phase: 20 }),
    strolls([106, 23.6], [67, 23.6], { phase: 9, wears: 'hiker' }),
    // by the road, for you
    stands(18, 10.4, -0.5, { does: 'cheer' }),
    stands(19.2, 10.6, -0.4, { does: 'cheer', size: CHILD }),
    stands(66.5, 10.8, -0.5, { does: 'cheer', wears: 'cyclist' }),
    stands(124, 10.6, -0.5, { does: 'cheer' }),
    stands(125.2, 10.5, -0.4, { does: 'cheer', wears: 'shopper' }),
  ];
}
