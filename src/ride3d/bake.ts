/**
 * What's worked out when the app is built, so that riders' devices needn't. The build runs this in Node (build/bake.mjs),
 * with a page and a graphics card that only seem to be there.
 */
import '../fastArrays';
import { defaultCosmetics, lookOf, SLOTS, type Look } from '../game/look';
import { ROAD_IDS } from '../game/world/roads';
import { routeOf, START_IDS, tripRoute, type TripRoute } from '../game/world/trip';
import { HIGH_SHARE, type Settings } from '../settings';
import { Reading, Writing, type Book } from './book';
import { drop, openCard } from './card';
import type { Ways } from './known';
import { Portrait } from './portrait';
import { pretend, refresh, thereOn } from './pretend';
import { picturedAs, type Quality } from './quality';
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

/** Build a scene with that book, and do something with it, on a device like that (pretend.ts). Another one has another graphics card. */
const withScene = <T>({ sky, quality }: Kind, look: Look, book: Book, then: (world: World) => Promise<T>, ...device: [userAgent?: string, ratio?: number]) =>
  pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: 'world' }), { theme: sky, look, quality, book });
    await world.start();
    finish(world.build());
    const out = await then(world);
    world.dispose();
    drop((await openCard()).device);
    return out;
  }, ...device);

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

/** A book that was written before. */
const read = (chapters: Chapter[]): Book => ({
  *open(name) {
    return new Reading(name, chapters.find((c) => c.name === name)!.bytes);
  },
});

/**
 * Every way to draw that a ride asks of the graphics card, in that order. `userAgent` says on what: a phone's pixels are so
 * small that some things are left out. The scene is read from its book, which shows that one can: also here, where there has been
 * another like it before.
 */
export function waysOf(kind: Kind, chapters: Chapter[], userAgent: string): Promise<Ways> {
  const [look, ...looks] = everyLook();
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
  return withScene(kind, look, read(chapters), draw, userAgent);
}

/** All of the world: every road there is, as the longest stretch of it that's ridden on any trip. */
function everyRoad() {
  const turns = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];
  const routes = START_IDS.flatMap((start) => turns.map((switched) => tripRoute({ start, switched })));
  return ROAD_IDS.map((id) => {
    const all = routes.flatMap((route) => route.legs.filter((l) => l.road === id).map((l) => ({ route, from: l.at, to: l.at + l.to - l.from })));
    return all.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  });
}

/**
 * So much may be on the graphics card of an iPad at the most (MB), for each level. The card has no memory of its own there:
 * it's the page's as well, and what Safari and the card's driver need for themselves comes on top, which is as much again or
 * more. Past some limit that it won't tell, an iPad takes the card away. Something new that's over this had better be smaller.
 */
const ROOM_MB: Record<Quality, number> = { ultra: 445, medium: 365, low: 225 };
/** the largest there is, in CSS's pixels: each is two by two of its own */
const LARGEST = [1376, 1032] as const;
/** all of the world is ridden with a picture every so often (m) */
const STEP_M = 50;

/** Ride all of the world on an iPad, with the book of it: how much is on its graphics card at the most (MB)? It fails if that's too much. */
export function roomFor(kind: Kind, chapters: Chapter[]): Promise<number> {
  const ride = async (world: World) => {
    const there = thereOn((await openCard()).device);
    world.setDetail(picturedAs(world.detail, 1, { graphics: kind.quality, smooth: true }));
    world.resize(...LARGEST);
    let most = { mb: 0, of: '' };
    for (const { route, from, to } of everyRoad()) {
      world.setRoute(route);
      for (let d = from; d < to; d += STEP_M) {
        world.frame(1 / 60, { d, v: 8, cadence: 88 } as never);
        const all: Record<string, number> = {};
        for (const { bytes, how } of there.values()) {
          const what = 'format' in how ? 'pictures' : how.label || 'other numbers';
          all[what] = (all[what] ?? 0) + bytes / 1e6;
        }
        const mb = Object.values(all).reduce((a, b) => a + b);
        if (mb > most.mb) most = { mb, of: Object.entries(all).map(([what, n]) => `${what} ${n.toFixed()}`).join(', ') };
      }
      await breathe();
    }
    if (most.mb > ROOM_MB[kind.quality]) throw new Error(`${kind.quality} at ${kind.sky} takes ${most.mb.toFixed()} MB on the graphics card of an iPad, and there's only to be ${ROOM_MB[kind.quality]}: ${most.of}`);
    return most.mb;
  };
  return withScene(kind, everyLook()[0], read(chapters), ride, 'iPad', 2);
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
