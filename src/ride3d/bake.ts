/**
 * What's worked out when the app is built, so that riders' devices needn't. The build runs this in Node (build/bake.mjs),
 * with a page and a graphics card that only seem to be there.
 */
import '../fastArrays';
import { defaultCosmetics, lookOf, SLOTS, type Look } from '../game/look';
import { routeOf, START_IDS, type TripRoute } from '../game/world/trip';
import { HIGH_SHARE, type Settings } from '../settings';
import { Reading, Writing, type Book } from './book';
import { drop, openCard } from './card';
import type { Ways } from './known';
import { Portrait } from './portrait';
import { pretend, refresh } from './pretend';
import type { Quality } from './quality';
import { StartRider } from './startRider';
import { breathe, finish } from './steps';
import { wayAhead } from './way';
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

interface Kind {
  sky: Settings['sky'];
  quality: Quality;
}
/** A chapter of a book: what it's called, what's in it, and how long that took to work out (ms). */
interface Chapter {
  name: string;
  bytes: Uint8Array;
  ms: number;
}

/** Build a scene with that book, and do something with it, on a device that says it's a `userAgent`. Another one has another graphics card. */
const withScene = <T>({ sky, quality }: Kind, look: Look, book: Book, then: (world: World) => Promise<T>, userAgent?: string) =>
  pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: 'world' }), { theme: sky, look, quality, book });
    await world.start();
    finish(world.build());
    const out = await then(world);
    world.dispose();
    drop((await openCard()).device);
    return out;
  }, userAgent);

/** Everything that takes long to work out of a scene, as it's written down (book.ts). */
export async function bookOf(kind: Kind): Promise<Chapter[]> {
  const all: { name: string; page: Writing }[] = [];
  const book: Book = {
    *open(name) {
      const page = new Writing();
      all.push({ name, page });
      return page;
    },
  };
  await withScene(kind, everyLook()[0], book, async () => {});
  return all.map(({ name, page: { bytes, ms } }) => ({ name, bytes, ms }));
}

/**
 * Every way to draw that a ride asks of the graphics card, in that order. `userAgent` says on what: a phone's pixels are so
 * small that some things are left out. The scene is read from its book, which shows that one can: also here, where there has been
 * another like it before.
 */
export function waysOf(kind: Kind, chapters: Chapter[], userAgent: string): Promise<Ways> {
  const [look, ...looks] = everyLook();
  const book: Book = {
    *open(name) {
      return new Reading(name, chapters.find((c) => c.name === name)!.bytes);
    },
  };
  const draw = async (world: World) => {
    world.resize(800, 500);
    const others = { d: 5, v: 8 };
    // the way painted into a junction has all the paint there is, with the dashes on the other road
    const route = world.route as TripRoute;
    const way = wayAhead({ route, d: 0, v: 8, turn: route.turns[0], attempt: null, workout: null, gap: null });
    const ride = async () => {
      do {
        world.frame(1 / 60, { d: 0, v: 8, cadence: 88, way, ghost: { ...others, opacity: 1 }, pacer: { ...others, l: 1, there: 1 } } as never);
        await breathe();
      } while (!world.ready);
    };
    await ride();
    for (const start of START_IDS) {
      world.setRoute(routeOf({ routeId: 'world', trip: { start, switched: [] } }));
      await ride();
    }
    if (kind.quality === 'ultra') {
      for (const share of SHARES) {
        for (const smooth of [true, false]) {
          world.setDetail({ ...world.detail, share, smooth });
          await ride();
        }
      }
    }
    const { known } = await openCard();
    // the rest is for what only some riders wear
    const always = known.all.ways.length;
    for (const l of looks) {
      world.setRider(l);
      await ride();
    }
    return { ...known.all, always };
  };
  return withScene(kind, look, book, draw, userAgent);
}

/** The same for pictures of riders and their parts, which are on most other pages: first what any of them asks for, beginning with the one on Home. */
export const waysOfPictures = () =>
  pretend(async (canvas) => {
    const looks = everyLook();
    const mood = 'neutral';
    const portraits = looks.map((look) => () => {
      const one = new Portrait(canvas, { look, mood });
      return { draw: () => one.draw(0, 0, 0), dispose: () => one.dispose() };
    });
    for (const make of [() => new StartRider(canvas, { start: 'town', sky: 'day', look: looks[0], mood }), ...portraits]) {
      const one = make();
      let there = false;
      void one.draw().then(() => (there = true));
      for (; !there; await breathe()) refresh();
      one.dispose();
    }
    const { device, known } = await openCard();
    drop(device);
    return known.all;
  });
