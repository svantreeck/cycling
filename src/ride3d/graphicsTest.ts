/**
 * graphics-test.html: what each part of the picture takes this device's graphics card, in town, by the lake and in the bamboo. It's on
 * the site, though nothing links to it, as a phone or a tablet only has WebGPU for pages from the web.
 *
 * Frames are handed over as fast as they're drawn, not one for each refresh of the screen, and one part is left out at a time. A device
 * speeds up and slows down by itself, so each part is compared with everything just before and just after it, in two rounds.
 * It also says how long each step of loading took. graphics-test.html?trees is shorter: the wooded shores of Silvermere, riding on.
 * graphics-test.html?land takes the buildings and land apart, near and far, as an iPad draws them in a ride: with its shadows,
 * which three.js otherwise only draws once for each refresh of the screen.
 * And graphics-test.html?ride compares that with drawing as a ride does, or ?ride=full and ?ride=77 with doing so at that size (rideTest.ts).
 */
import '../fastArrays';
import type { Box3, Mesh, Vector3 } from 'three/webgpu';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeOf, type StartId } from '../game/world/trip';
import { compilerOff } from '../compiler';
import { DEFAULT_SETTINGS, pictureOf } from '../settings';
import type { Seer } from './crowd';
import { FAR_M } from './far';
import type { Forest } from './forest';
import { rideTest, type Row } from './rideTest';
import { World } from './world';

const RIDE = new URLSearchParams(location.search).has('ride');
const SIZE = new URLSearchParams(location.search).get('ride');
/** as big as the app draws the scene here unless told otherwise */
const FULL = SIZE === 'full' || (SIZE !== '77' && pictureOf(DEFAULT_SETTINGS) === 'smooth');
const LAND = new URLSearchParams(location.search).has('land');
const TREES = RIDE || LAND || new URLSearchParams(location.search).has('trees');
const SPOTS: readonly { name: string; start: StartId; d: number }[] = TREES
  ? [
      ...(LAND ? [{ name: 'Town', start: 'town', d: 450 } as const] : []),
      { name: 'North shore', start: 'town', d: 2500 },
      ...(LAND ? [] : [{ name: 'Southeast', start: 'town', d: 7600 } as const]),
    ]
  : [
      { name: 'Town', start: 'town', d: 450 },
      { name: 'Lake shore', start: 'town', d: 4500 },
      { name: 'Bamboo', start: 'jade', d: 1000 },
    ];
/** how far you go on each frame (m): at 20 m/s, trees come into view and go out of it */
const STEP_M = TREES ? 0.33 : 0.1;
const roadFrom = (start: StartId) => routeOf({ routeId: 'world', trip: { start, switched: [] } });
/** frames to draw before timing, once everything is there, and to time */
const SETTLE = 8;
const TIMED = 24;
const ROUNDS = 2;
/** but no longer than this for each part (ms) */
const PATIENCE_MS = 5000;
/** a frame that takes this long isn't coming (ms) */
const STALLED_MS = 20_000;
/** for each spot, what a frame took with everything each time (ms), and what it saved to leave each part out, each round */
interface Found {
  all: number[][];
  js: number[];
  saved: { name: string; ms: number[][] }[];
}

type Drawn = { draw(...a: never[]): unknown };
interface Part {
  mesh: Mesh;
  drawn: number;
}
type View = 'color' | 'first' | 'mirrored' | 'mid' | 'wide';
interface Cell {
  at?: unknown;
  things: ({ own: Mesh; levels?: unknown } & Partial<Record<View, Part>>)[];
  box: Box3;
  groups: Record<View, { visible: boolean; needsUpdate: boolean; isBundleGroup: boolean }>;
}
/** what the world keeps to itself */
interface Inside {
  effects?: { shade?: Drawn; glow?: Drawn };
  reflections?: Drawn & { uniforms: { mirrored: { value: number } } };
  sky: Drawn & { shadow?: Drawn };
  riderShadow: Drawn;
  shadowTurns: { next(): boolean };
  handover?: { on: boolean };
  forest: Forest;
  crowd: { group: { visible: boolean } };
  places: { place: { meadow?: { group: { visible: boolean } } } }[];
  scenery: { cells: Map<string, Cell>; from: Vector3; squares: { far: boolean; both: number }[]; changeSquares?(): void };
  renderer: { _animation?: { nodes?: { nodeFrame?: { update(): void } } } };
}

const out = document.getElementById('out')!;
const say = (text: string) => (out.innerHTML = `<p>${text}</p>`);

async function run() {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const world = new World(canvas, roadFrom('town'), { theme: TREES ? 'day' : 'dusk', camera: TREES ? 'low' : 'flow', look: lookOf(defaultCosmetics(), 14), quality: 'ultra' });
  /** rejects once there's no going on */
  let stop!: (why: Error) => void;
  const stopped = new Promise<never>((_, no) => (stop = no));
  stopped.catch(() => {});
  world.renderer.onDeviceLost = ({ message, reason }) => stop(new Error(`the graphics card was lost (${[reason, message].filter(Boolean).join(': ')})`));
  // Safari takes its time to free a page's graphics memory, and loading it again takes as much a second time: an iPad ran out
  addEventListener('pagehide', () => (world.renderer.backend as unknown as { device?: { destroy(): void } }).device?.destroy());
  world.resize(innerWidth, innerHeight);
  const w = world as unknown as Inside;

  /** leave a step out, and what it last made in place; returns how to put it back */
  const skip = (o: Drawn | undefined) => {
    if (!o) return () => {};
    o.draw = () => {};
    // back to its class's
    return () => void delete (o as Partial<Drawn>).draw;
  };
  const hide = (things: ({ visible: boolean } | undefined)[]) => {
    const were = things.filter((t) => !!t).filter((t) => t.visible);
    for (const t of were) t.visible = false;
    return () => were.forEach((t) => (t.visible = true));
  };
  const share = (s: number) => {
    const { share: was } = world.detail;
    world.setDetail({ ...world.detail, share: s });
    return () => world.setDetail({ ...world.detail, share: was });
  };
  const { scenery } = world;
  // there are none until it has loaded
  const cells = () => [...w.scenery.cells.values()];
  /** look at how much of everything to draw all over again, and all at once */
  const refit = () => {
    for (const c of cells()) c.at = undefined;
    w.scenery.from.set(Infinity, 0, 0);
  };
  /** Leave out what looks smaller than so many times as much as usual. */
  const coarse = (times: number) => {
    const { update } = scenery;
    scenery.update = (from, sizes) => update.call(scenery, from, { ...sizes, view: { least: sizes.view.least * times, lit: sizes.view.lit * times } });
    refit();
    return () => {
      delete (scenery as Partial<typeof scenery>).update;
      refit();
    };
  };
  /** Leave the ground out, or all but the ground. */
  const only = (ground: boolean) => {
    const were = cells().flatMap((c) => c.things).filter((t) => !!t.levels !== ground).map((t) => t.own).filter((o) => o.visible);
    for (const o of were) o.visible = false;
    refit();
    return () => {
      for (const o of were) o.visible = true;
      refit();
    };
  };
  /** Leave buildings and land out of what some cameras see. */
  const unseen = (...by: Seer[]) => {
    const { seenBy } = scenery;
    scenery.seenBy = (camera, as) => {
      seenBy.call(scenery, camera, as);
      if (by.includes(as)) scenery.group.children = [];
    };
    return () => void delete (scenery as Partial<typeof scenery>).seenBy;
  };
  /** Leave out the buildings and land that are further off than FAR_M, or those that aren't, in the view and in the water. */
  const onSide = (far: boolean) => {
    const { seenBy } = scenery;
    const off = new Map<unknown, boolean>();
    for (const c of cells()) for (const g of Object.values(c.groups)) off.set(g, c.box.distanceToPoint(w.scenery.from) > FAR_M === far);
    scenery.seenBy = (camera, as) => {
      seenBy.call(scenery, camera, as);
      if (as === 'view' || as === 'mirror') scenery.group.children = scenery.group.children.filter((g) => !off.get(g));
    };
    return () => void delete (scenery as Partial<typeof scenery>).seenBy;
  };
  /** Draw far-off squares of the land piece by piece, not as one (far.ts). */
  const inPieces = () => {
    w.scenery.changeSquares = () => {};
    for (const s of w.scenery.squares) Object.assign(s, { far: false, both: 0 });
    refit();
    return () => {
      delete w.scenery.changeSquares;
      refit();
    };
  };
  const both = (...them: (() => () => void)[]) => () => {
    const backs = them.map((leaveOut) => leaveOut());
    return () => backs.forEach((back) => back());
  };
  const noShadows = () => ((w.shadowTurns.next = () => false), () => void delete (w.shadowTurns as Partial<typeof w.shadowTurns>).next);
  /** Draw what can't be seen as well, and don't look for it. */
  const showHidden = () => {
    Object.assign(world.hidden, { look: () => {}, glance: () => undefined });
    return () => {
      for (const k of ['look', 'glance'] as const) delete (world.hidden as Partial<typeof world.hidden>)[k];
    };
  };
  /** Draw the trees that can't be seen as well. */
  const allTrees = () => {
    const { update } = w.forest;
    w.forest.update = (camera, level, hazeM, _hidden, pixel) => update.call(w.forest, camera, level, hazeM, undefined, pixel);
    return () => void delete (w.forest as Partial<Forest>).update;
  };
  /** As many things to draw as ever, but a single triangle of each. */
  const slivers = () => {
    scenery.update = () => {};
    for (const c of cells()) {
      for (const t of c.things) for (const v of ['color', 'first', 'mirrored', 'mid', 'wide'] as const) if (t[v]) {
        t[v].mesh.geometry.setDrawRange(0, 3);
        t[v].drawn = -1;
      }
    }
    scenery.again();
    return () => {
      delete (scenery as Partial<typeof scenery>).update;
      refit();
    };
  };
  /** Tell the graphics card each step every time, instead of having them recorded. */
  const unrecorded = () => {
    const groups = cells().flatMap((c) => Object.values(c.groups));
    for (const g of groups) g.isBundleGroup = false;
    return () => {
      for (const g of groups) g.isBundleGroup = true;
      scenery.again();
    };
  };
  /** Hand over every picture by itself, as three.js does. */
  const oneByOne = () => {
    const { handover } = w;
    if (!handover) return () => {};
    handover.on = false;
    return () => void (handover.on = true);
  };
  const TREE_PARTS: [string, () => () => void][] = [
    ['all the trees', () => hide([w.forest.group])],
    ['leaving out hidden trees', allTrees],
    ['grass and people', () => hide([w.crowd.group, ...w.places.map(({ place }) => place.meadow?.group)])],
    ['buildings and land in the water', () => unseen('mirror')],
    ['soft shade', () => skip(w.effects?.shade)],
    ['clouds', () => skip(w.sky)],
  ];
  const LAND_PARTS: [string, () => () => void][] = [
    ['all buildings and land', () => unseen('view', 'mirror')],
    ['those over 800 m off', () => onSide(true)],
    ['those nearer than that', () => onSide(false)],
    // less than nothing if it's worth it
    ['drawing far squares as one', inPieces],
    ['handing over a frame in one go', oneByOne],
    ['all but one triangle of each thing', slivers],
    ['buildings and land in the water', () => unseen('mirror')],
    ['shadows', noShadows],
    ['all the trees', () => hide([w.forest.group])],
    ['soft shade and glow', both(() => skip(w.effects?.shade), () => skip(w.effects?.glow))],
    ['a third of the pixels each way', () => share(0.52)],
  ];
  const PARTS: [string, () => () => void][] = LAND ? LAND_PARTS : TREES ? TREE_PARTS : [
    ['buildings and land', () => hide([scenery.group])],
    ['only the land', () => only(false)],
    ['only the buildings', () => only(true)],
    ['both, in the picture itself', () => unseen('view')],
    ['both, in the shadows', () => unseen('sharp', 'mid', 'wide')],
    ['both, in the water', () => unseen('mirror')],
    ['all but one triangle of each thing', slivers],
    // less than nothing if it's worth it
    ['leaving out what is hidden', showHidden],
    ['details under 3 pixels', () => coarse(3)],
    ['recording the steps', unrecorded],
    ['the pass for depth first', () => hide(cells().map((c) => c.groups.first))],
    ['shadows', noShadows],
    ['soft shade', () => skip(w.effects?.shade)],
    ['clouds', () => skip(w.sky)],
    ['trees, grass and people', () => hide([w.forest.group, w.crowd.group, ...w.places.map(({ place }) => place.meadow?.group)])],
    ['a third of the pixels each way', () => share(0.67)],
  ];
  const found: Found = { all: SPOTS.map(() => []), js: [], saved: PARTS.map(([name]) => ({ name, ms: SPOTS.map(() => []) })) };
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

  let compiler = '';
  let memory = '';
  /** the steps of loading, and how long each took (ms) */
  const steps: [string, number][] = [];
  let since = performance.now();
  const step = (name: string) => {
    const now = performance.now();
    if (steps.at(-1)?.[0] === name) steps.at(-1)![1] += now - since;
    else steps.push([name, now - since]);
    since = now;
  };
  const show = (doing: string) => {
    const { width, height } = world.renderer.domElement;
    const { all, js, saved } = found;
    const row = (name: string, cells: string[]) => `<tr><td>${name}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
    const about = (a: number[]) => (a.length ? `${mean(a).toFixed(1)}${a.length > 1 ? ` ± ${((Math.max(...a) - Math.min(...a)) / 2).toFixed(1)}` : ''}` : '');
    out.innerHTML = `<p>${doing}</p><table><tr><th></th>${SPOTS.map((s) => `<th>${s.name}</th>`).join('')}</tr>
      ${row('a frame takes (ms)', all.map(about))}${row('of which our own code', js.map((x) => x.toFixed(1)))}${row('saved by leaving out:', [])}
      ${saved.map(({ name, ms }) => row(name, ms.map(about))).join('')}</table>
      <p style="margin:8px 0 0">Loading: ${steps.map(([name, ms]) => `${name} ${(ms / 1000).toFixed(1)} s`).join(' · ')}</p>
      <p style="margin:8px 0 0">${[`${width} × ${height}`, compiler, memory].filter(Boolean).join(' · ')}</p>`;
  };

  let doing = 'Starting';
  await Promise.race([
    stopped,
    world.load((share, next) => {
      step(doing);
      doing = next;
      show(`${doing}… ${Math.round(share * 100)}%`);
    }, () => false),
  ]);
  step(doing);
  if (!world.drawn()) return say('This browser has no WebGPU, so there is nothing to time.');

  const frame = async (d: number) => {
    const began = performance.now();
    if (LAND) w.renderer._animation?.nodes?.nodeFrame?.update();
    world.frame(1 / 60, { d, v: 8, cadence: 88, powerFrac: 0.8, target: null, grades: [], guide: [] });
    own.push(performance.now() - began);
    let late = 0;
    const stalled = new Promise<never>((_, no) => (late = window.setTimeout(() => no(new Error('the graphics card stopped answering')), STALLED_MS)));
    await Promise.race([world.drawn(), stopped, stalled]).finally(() => clearTimeout(late));
  };
  /** what our own code took for each (ms) */
  let own: number[] = [];
  /** How long a frame takes at `d` (ms), with the next always ready, so that the graphics card never has to wait. */
  const time = async (d: number) => {
    const began = performance.now();
    for (let i = 0; i < SETTLE || (!world.ready && performance.now() - began < PATIENCE_MS); i++) await frame(d);
    let before = frame(d);
    await before;
    const from = performance.now();
    before = frame(d);
    let n = 0;
    for (; n < TIMED && performance.now() - from < PATIENCE_MS; n++) {
      const next = frame(d + n * STEP_M);
      await before;
      before = next;
    }
    await before;
    return (performance.now() - from) / (n + 1);
  };

  /** Get there, and let everything that comes into view get ready. */
  const go = async ({ name, start, d }: (typeof SPOTS)[number]) => {
    world.setRoute(roadFrom(start));
    for (let i = 0; i < 90; i++) {
      if (i % 10 === 0) {
        show(`Going to ${name}… ${Math.round((i / 90) * 100)}%`);
        await new Promise(requestAnimationFrame);
      }
      await frame(d);
    }
  };
  if (LAND) world.setDetail({ ...world.detail, share: FULL ? 1 : 0.77, smooth: true });
  await frame(SPOTS[0].d);
  step('First picture');
  while (!world.ready && performance.now() - since < STALLED_MS) {
    await new Promise(requestAnimationFrame);
    await frame(SPOTS[0].d);
  }
  step('Getting the rest ready');
  compiler = (await compilerOff()) ? 'JavaScript compiler OFF (an ad blocker?)' : 'JavaScript compiler on';
  if (RIDE) {
    await go(SPOTS[0]);
    const cells = ({ name, fps, frame: ms, app, gpu }: Row) => `<tr><td>${name}</td>${[fps, ms, app, gpu].map((x) => `<td>${x === undefined ? '' : x.toFixed(1)}</td>`).join('')}</tr>`;
    await rideTest(world, {
      full: FULL,
      flatOut: time,
      going: stopped,
      show: (now, rows) => {
        out.style.display = now === null ? 'none' : '';
        out.innerHTML = `<p>${now ?? ''}</p><table><tr><th></th><th>fps</th><th>frame ms</th><th>app ms</th><th>gpu ms</th></tr>${rows.map(cells).join('')}</table>
          <p style="margin:8px 0 0">Loading: ${steps.map(([name, ms]) => `${name} ${(ms / 1000).toFixed(1)} s`).join(' · ')}</p>
          <p style="margin:8px 0 0">${world.renderer.domElement.width} × ${world.renderer.domElement.height} · ${compiler} · ${world.graphicsMB} MB</p>`;
      },
    });
    document.title = 'Done';
    return;
  }
  for (const [k, spot] of SPOTS.entries()) {
    const { name, d } = spot;
    await go(spot);
    const everything = async () => {
      const ms = await time(d);
      found.all[k].push(ms);
      return ms;
    };
    own = [];
    let before = await everything();
    found.js[k] = middle(own);
    for (let round = 1; round <= ROUNDS; round++)
      for (const [i, [part, leaveOut]] of PARTS.entries()) {
        show(`${name}, round ${round} of ${ROUNDS}: without ${part}… Please leave the screen on.`);
        await new Promise(requestAnimationFrame);
        const back = leaveOut();
        const without = await time(d);
        back();
        const after = await everything();
        found.saved[i].ms[k].push((before + after) / 2 - without);
        before = after;
      }
  }
  memory = `${world.graphicsMB} MB`;
  show('Done: a screenshot of this is all that is needed.');
  document.title = 'Done';
}

// what it has found so far stays on the page
run().catch((e) => {
  out.style.display = '';
  const why = document.createElement('p');
  why.textContent = `It stopped: ${e instanceof Error ? e.message : String(e)}. A screenshot of this still helps.`;
  out.prepend(why);
});
