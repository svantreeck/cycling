/**
 * What's worked out when the app is built, so that riders' devices needn't. The build runs this in Node (build/bake.mjs),
 * with a page and a graphics card that only seem to be there.
 */
import '../fastArrays';
import { defaultCosmetics, lookOf, SLOTS, type Look } from '../game/look';
import { routeOf } from '../game/world/trip';
import { HIGH_SHARE, type Settings } from '../settings';
import { openCard } from './card';
import type { Ways } from './known';
import { pretend, refresh } from './pretend';
import type { Quality } from './quality';
import { breathe } from './steps';
import { World } from './world';

/** Riders who wear, and ride, everything there is between them. */
function everyLook(): Look[] {
  const plain = lookOf(defaultCosmetics(), 1);
  // the others only come in colors
  const slots = Object.entries(SLOTS).flatMap(([slot, { options }]) => (options.length ? [[slot, options.map((o) => o.id)] as const] : []));
  return Array.from({ length: Math.max(...slots.map(([, ids]) => ids.length)) }, (_, i) => ({ ...plain, ...Object.fromEntries(slots.map(([slot, ids]) => [slot, ids[i % ids.length]])) }));
}

/** what the scene is drawn at when it's to be drawn smaller, by the rider's choice or as that's all the device can do */
const SHARES = [1, HIGH_SHARE, 0.67];

/** Every way to draw that a ride asks of the graphics card, in that order. `userAgent` says on what: a phone's pixels are so small that some things are left out. */
export const waysOf = (sky: Settings['sky'], quality: Quality, userAgent: string): Promise<Ways> =>
  pretend(async (canvas) => {
    const [look, ...looks] = everyLook();
    const world = new World(canvas, routeOf({ routeId: 'world' }), { theme: sky, camera: 'flow', look, quality });
    await world.start();
    for (const _ of world.build()) refresh();
    world.resize(800, 500);
    const others = { d: 5, v: 8 };
    const ride = async () => {
      do {
        refresh();
        world.frame(1 / 60, { d: 0, v: 8, cadence: 88, powerFrac: 0.8, target: 0.8, grades: [], guide: [], ghost: { ...others, opacity: 1 }, pacer: { ...others, l: 1, there: 1 } } as never);
        await breathe();
      } while (!world.ready);
    };
    await ride();
    for (const l of looks) {
      world.setRider(l);
      await ride();
    }
    if (quality === 'ultra') {
      for (const share of SHARES) {
        for (const smooth of [true, false]) {
          world.setDetail({ ...world.detail, share, smooth });
          await ride();
        }
      }
    }
    const { known } = await openCard();
    world.dispose();
    return known.all;
  }, userAgent);
