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
import type { Cost, Costs } from './budget';
import { drop, openCard } from './card';
import { unlisted, type Ways } from './known';
import { Portrait } from './portrait';
import { drawnOn, pretend, refresh, thereOn, type Drawn } from './pretend';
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

declare const process: { threadCpuUsage(): { user: number; system: number } };
/** For how long this thread has had a processor to itself: that hardly depends on what else the machine is doing. */
function busyMs() {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

/** On what (pretend.ts), and is nobody waiting for it? */
interface How {
  userAgent?: string;
  ratio?: number;
  gently?: boolean;
}
/** Build a scene with that book, and do something with it. Another one has another graphics card. `ms`: how long it took to build. */
const withScene = <T>({ sky, quality }: Kind, look: Look, book: Book, then: (world: World, ms: number) => Promise<T>, { userAgent, ratio, gently = false }: How = {}) =>
  pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: 'world' }), { theme: sky, look, quality, book, gently: () => gently });
    await world.start();
    const from = busyMs();
    finish(world.build());
    const out = await then(world, busyMs() - from);
    world.dispose();
    drop((await openCard()).device);
    return out;
  }, userAgent, ratio);

/** Everything that takes long to work out of a scene, as it's written down (book.ts), and how long it took to build all of it. */
export async function bookOf(kind: Kind): Promise<{ chapters: Chapter[]; ms: number }> {
  const all: { name: string; page: Writing }[] = [];
  const book: Book = {
    *open(name) {
      const page = new Writing();
      all.push({ name, page });
      return page;
    },
  };
  const ms = await withScene(kind, everyLook()[0], book, async (_, ms) => ms);
  return { chapters: all.map(({ name, page: { bytes, ms } }) => ({ name, bytes, ms })), ms };
}

/** A book that was written before. `took` is told how long each of its chapters takes to build all the same. */
const read = (chapters: Chapter[], took: (name: string, ms: number) => void = () => {}): Book => ({
  *open(name) {
    const from = busyMs();
    const page = new Reading(name, chapters.find((c) => c.name === name)!.bytes);
    const { close } = page;
    page.close = () => {
      close.call(page);
      took(name, busyMs() - from);
    };
    return page;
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
  return withScene(kind, look, read(chapters), draw, { userAgent });
}

/** How often something is in any of these texts: each match, by what it begins with. */
function countIn(texts: string[], what: RegExp, at: string): Cost {
  const of: Cost['of'] = {};
  let n = 0;
  for (const text of texts) for (const [, name] of text.matchAll(what)) {
    of[name] = (of[name] ?? 0) + 1;
    n++;
  }
  return { n, at, of };
}
/** How much there is to work through for the graphics card in all those ways to draw, on the device and under the sky that `at` says. */
export function shadersOf({ texts, ways, always }: Ways, at: string): Pick<Costs, 'shaders' | 'looks' | 'loops'> {
  const pixels = (some: Ways['ways']) => [...new Set(some.flatMap(({ fragment }) => fragment ?? []))];
  const all = pixels(ways);
  const needed = pixels(ways.slice(0, always)).length;
  const own = all.map((i) => texts[i]);
  return {
    shaders: { n: all.length, at, of: { 'for everyone': needed, 'for what only some riders wear': all.length - needed } },
    looks: countIn(own, /\b(texture(?:Sample|Load|Gather)\w*)\s*\(/g, at),
    loops: countIn(own, /\b(for|while|loop)\b\s*[({]/g, at),
  };
}

/** All of the world: every road there is, as the longest stretch of it that's ridden on any trip, and how far along itself a place on that is. */
function everyRoad() {
  const turns = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];
  const routes = START_IDS.flatMap((start) => turns.map((switched) => tripRoute({ start, switched })));
  return ROAD_IDS.map((id) => {
    const all = routes.flatMap((route) => route.legs.filter((l) => l.road === id).map((l) => ({ id, route, from: l.at, to: l.at + l.to - l.from, own: (d: number) => l.from + d - l.at })));
    return all.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
  });
}

/** the largest iPad there is, in CSS's pixels: each is two by two of its own */
const LARGEST = [1376, 1032] as const;
const SPEED = 8;
/** the world is ridden with a frame every so often (m): twice as many would hardly find more */
const STEP_M = 50;

/**
 * Ride every road. Each frame comes as long after the last one as it takes to get there: so the camera has come round the
 * bend, and all pictures are drawn again, where two in a row would take turns. `then` is told where that is, such as
 * `lake@5583`: 5583 m along the lake's own road.
 */
async function everywhere(world: World, then: (at: string) => void) {
  for (const { id, route, from, to, own } of everyRoad()) {
    world.setRoute(route);
    for (let d = from; d < to; d += STEP_M) {
      world.frame(STEP_M / SPEED, { d, v: SPEED, cadence: 88 } as never);
      then(`${id}@${Math.round(own(d))}`);
      // the card answers what hides what, which is then asked again
      await breathe();
    }
  }
}

/** Do something while the clock stands still. What a frame has only so long for, such as planting grass (meadow.ts), is then all done, on a slow machine too. */
async function timeless<T>(run: () => Promise<T>): Promise<T> {
  const { now } = performance;
  performance.now = () => 0;
  try {
    return await run();
  } finally {
    performance.now = now;
  }
}

/** Which of a frame's pictures is that? */
function nameOf({ on, depth }: Drawn) {
  if (!on) return 'shadows';
  // these cover all of the screen, with next to nothing to draw
  if (!depth) return 'steps';
  if (on === 'page') return 'view';
  // it only says how far off everything is (hidden.ts)
  if (on.format === 'r8unorm') return 'hiding';
  return on.width < LARGEST[0] ? 'water' : 'view';
}

/** The place with the most of something, out of all it's shown. */
class Most implements Cost {
  n = 0;
  at = '';
  of: Cost['of'] = {};

  see(at: string, parts: [what: string, n: number][]) {
    const n = parts.reduce((sum, [, k]) => sum + k, 0);
    if (n <= this.n) return;
    Object.assign(this, { n, at, of: {} });
    for (const [what, k] of parts) this.of[what] = (this.of[what] ?? 0) + k;
  }
}

interface Ridden {
  costs: Pick<Costs, 'memory' | 'triangles' | 'draws'>;
  /** how long it took to build, though there's a book: in all, and for each chapter */
  ms: number;
  parts: [name: string, ms: number][];
  /** what it asked of the card that isn't in the list of ways to draw (known.ts) */
  late: string[];
}
/**
 * Ride all of the world on an iPad, with the book of it and the list of ways to draw: how much is on its graphics card at the
 * most, how much is drawn in one frame, and is all it asks for in that list? It's built the way it is behind Home, while
 * nobody waits for it: the list was made the other way, and it's to do for both.
 */
export function rideAll(kind: Kind, chapters: Chapter[], list: Ways): Promise<Ridden> {
  const parts: Ridden['parts'] = [];
  const ride = async (world: World, ms: number) => {
    const { device, known } = await openCard();
    const there = thereOn(device);
    world.setDetail(picturedAs(world.detail, 1, { graphics: kind.quality, smooth: true }));
    world.resize(...LARGEST);
    drawnOn(device);
    const [memory, triangles, draws] = [new Most(), new Most(), new Most()];
    await everywhere(world, (at) => {
      memory.see(at, [...there.values()].map(({ bytes, how }) => ['format' in how ? 'pictures' : how.label || 'other numbers', bytes / 1e6]));
      const drawn = drawnOn(device).map((p) => ({ name: nameOf(p), ...p }));
      triangles.see(at, drawn.map((p) => [p.name, p.triangles / 1e6]));
      draws.see(at, drawn.map((p) => [p.name, p.draws]));
    });
    const costs = { memory: { ...memory }, triangles: { ...triangles }, draws: { ...draws } };
    parts.push(['between chapters', parts.reduce((left, [, part]) => left - part, ms)]);
    return { costs, ms, parts, late: unlisted(known.all, list) };
  };
  const book = read(chapters, (name, ms) => parts.push([name, ms]));
  return withScene(kind, everyLook()[0], book, (world, ms) => timeless(() => ride(world, ms)), { userAgent: 'iPad', ratio: 2, gently: true });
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
