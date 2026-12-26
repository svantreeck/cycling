/**
 * graphics-test.html: what each part of the picture takes this device's graphics card, in town and by the lake. It's on
 * the site, though nothing links to it, as a phone or a tablet only has WebGPU for pages from the web.
 *
 * Frames are handed over as fast as they're drawn, not one for each refresh of the screen, and one part is left out at a time.
 */
import '../fastArrays';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeOf } from '../game/world/trip';
import { World } from './world';

const SPOTS = [
  { name: 'Town', d: 450 },
  { name: 'Jadewater', d: 4500 },
];
/** frames to draw before timing, once everything is there, and to time */
const SETTLE = 12;
const TIMED = 36;
/** but no longer than this for each part (ms) */
const PATIENCE_MS = 5000;

type Drawn = { draw(...a: never[]): unknown };
/** what the world keeps to itself */
interface Inside {
  effects?: { shade?: Drawn; glow?: Drawn };
  reflections?: Drawn & { uniforms: { mirrored: { value: number } } };
  sky: Drawn & { shadow?: Drawn };
  riderShadow: Drawn;
  shadow: { autoUpdate: boolean };
  forest: { group: { visible: boolean } };
  crowd: { group: { visible: boolean } };
  places: { place: { meadow?: { group: { visible: boolean } } } }[];
}

const out = document.getElementById('out')!;
const say = (text: string) => (out.innerHTML = `<p>${text}</p>`);

/** The world on a canvas of its own. */
async function build(rough: boolean, tell: (doing: string) => void) {
  const canvas = document.createElement('canvas');
  document.body.prepend(canvas);
  const world = new World(canvas, routeOf({ routeId: 'world', trip: { start: 'town', switched: [] } }), { theme: 'dusk', camera: 'flow', look: lookOf(defaultCosmetics(), 14), quality: 'ultra', rough });
  world.resize(innerWidth, innerHeight);
  await world.load((share, doing) => tell(`${doing}… ${Math.round(share * 100)}%`), () => false);
  return { world, canvas };
}

async function run() {
  const first = await build(false, say);
  let { world } = first;
  const w = world as unknown as Inside;
  if (!world.drawn()) return say('This browser has no WebGPU, so there is nothing to time.');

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
    world.setDetail({ ...world.detail, share: s });
    return () => world.setDetail({ ...world.detail, share: 1 });
  };
  const PARTS: [string, () => () => void][] = [
    ['everything', () => () => {}],
    ['clouds', () => skip(w.sky)],
    ['shadows of clouds', () => skip(w.sky.shadow)],
    ['land in the water', () => {
      const back = skip(w.reflections);
      if (w.reflections) w.reflections.uniforms.mirrored.value = 0;
      return back;
    }],
    ['shadows', () => ((w.shadow.autoUpdate = false), () => void (w.shadow.autoUpdate = true))],
    ['soft shade', () => skip(w.effects?.shade)],
    ['glow', () => skip(w.effects?.glow)],
    ['trees', () => hide([w.forest.group])],
    ['grass', () => hide(w.places.map(({ place }) => place.meadow?.group))],
    ['people', () => hide([w.crowd.group])],
    ['buildings and land', () => hide([world.scenery.group])],
    ['a third of the pixels each way', () => share(0.67)],
    ['everything, again', () => () => {}],
  ];
  const results = [...PARTS.map(([name], i) => ({ name: i === 0 || i === PARTS.length - 1 ? name : `without ${name}`, ms: [] as number[] })), { name: 'without 4x smoothing', ms: [] as number[] }];

  let memory = '';
  const show = (doing: string) => {
    const { width, height } = world.renderer.domElement;
    const cell = (i: number, k: number) => {
      const [ms, all] = [results[i].ms[k], results[0].ms[k]];
      if (ms === undefined) return '<td></td><td></td>';
      const plain = i === 0 || i === PARTS.length - 1;
      return `<td>${ms.toFixed(1)}</td><td>${plain ? '' : (all - ms).toFixed(1)}</td>`;
    };
    out.innerHTML = `<p>${doing}</p><table><tr><th>ms a frame</th>${SPOTS.map((s) => `<th>${s.name}</th><th>saves</th>`).join('')}</tr>${results.map(({ name }, i) => `<tr><td>${name}</td>${SPOTS.map((_, k) => cell(i, k)).join('')}</tr>`).join('')}</table><p style="margin:8px 0 0">${width} × ${height} ${memory && `· ${memory}`}</p>`;
  };

  const frame = (d: number) => {
    world.frame(1 / 60, { d, v: 8, cadence: 88, powerFrac: 0.8, target: null, grades: [], guide: [] });
    return world.drawn();
  };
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
      const next = frame(d + n * 0.1);
      await before;
      before = next;
    }
    await before;
    return (performance.now() - from) / (n + 1);
  };

  /** Get there, and let everything that comes into view get ready. */
  const go = async ({ name, d }: (typeof SPOTS)[number]) => {
    show(`Going to ${name}…`);
    for (let i = 0; i < 90; i++) await frame(d);
  };
  for (const [k, spot] of SPOTS.entries()) {
    const { name, d } = spot;
    await go(spot);
    for (const [i, [part, leaveOut]] of PARTS.entries()) {
      show(`${name}: ${i ? 'without ' : ''}${part}… Please leave the screen on.`);
      await new Promise(requestAnimationFrame);
      const back = leaveOut();
      results[i].ms[k] = await time(d);
      back();
    }
  }
  const { graphicsMB } = world;
  // that's made in from the start, so it takes another world
  world.dispose();
  first.canvas.remove();
  ({ world } = await build(true, (doing) => show(`Once more without smoothing: ${doing}`)));
  for (const [k, spot] of SPOTS.entries()) {
    await go(spot);
    results.at(-1)!.ms[k] = await time(spot.d);
  }
  memory = `${graphicsMB} MB, without smoothing ${world.graphicsMB} MB`;
  show('Done: a screenshot of this is all that is needed.');
  document.title = 'Done';
}

run().catch((e) => say(`It stopped: ${e instanceof Error ? e.message : String(e)}`));
