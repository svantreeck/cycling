/**
 * Dev only (start-pictures.html, not part of the build): takes the pictures of the starts that Home shows, and
 * build/starts.mjs saves them. Each is what a ride sees before it begins, from the same camera (startShot in chase.ts),
 * only without the rider: Home puts them there, in what they're wearing (startRider.ts). So each comes with the light
 * they stand in, and if that's the sun, a picture of nothing but their shadow, to go over it with them.
 */
import '../fastArrays';
import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeAt } from '../game/routes';
import { RUN_UP_M, START_IDS } from '../game/world/trip';
import type { Settings } from '../settings';
import { landsOf } from './lands';
import { PICTURE_ASPECT } from './screen';
import { seenFrom, startRoad } from './startPlace';
import type { StartLight } from './startRider';
import { finish } from './steps';
import { GRID_HIGH_M, World } from './world';

const HEIGHT = 1200;
const WIDTH = HEIGHT * PICTURE_ASPECT;
/** they're drawn this many times as big, and made smaller: that's finer */
const FINER = 2;
/** a shadow needs less */
const SHADE = 0.5;
const QUALITY = 0.75;
/** frames until everything has settled, and until all has taken note of the rider */
const SETTLE = 90;
const NOTICE = 8;
/** the horizon is a little higher than this in the pictures (0…1 from the top): no shadow on the road is */
const GROUND = 0.5;
/** a shadow counts where it takes this much of the light, and is worth a picture if there's this much of it (pixels) */
const FAINT = 0.08;
const LEAST = 500;

const SKIES: Settings['sky'][] = ['day', 'dusk'];
const nextRefresh = () => new Promise(requestAnimationFrame);

const send = (name: string, body: Blob | string) => fetch(`/taken/${name}`, { method: 'POST', body });
const savePicture = async (name: string, picture: OffscreenCanvas) => send(`${name}.webp`, await picture.convertToBlob({ type: 'image/webp', quality: QUALITY }));

async function takeAll(sky: Settings['sky']) {
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const world = new World(canvas, startRoad(START_IDS[0]), { theme: sky, look: lookOf(defaultCosmetics(), 1), quality: 'ultra' });
  await world.start();
  finish(world.build());
  world.renderer.setPixelRatio(FINER);
  world.resize(WIDTH, HEIGHT);
  const rider = world['rider'].group;
  const lights: Record<string, StartLight> = {};

  const frame = (dt: number) => world.frame(dt, { d: -RUN_UP_M, v: 0, cadence: 0, start: { at: { x: 0, y: 0, w: 1, h: 1 }, waits: true } });
  /** what's to be seen now, without time going on */
  const take = async (): Promise<OffscreenCanvas> => {
    for (let i = 0; i < NOTICE; i++) {
      await nextRefresh();
      frame(0);
    }
    const out = new OffscreenCanvas(WIDTH, HEIGHT);
    const to = out.getContext('2d')!;
    to.imageSmoothingQuality = 'high';
    to.drawImage(canvas, 0, 0, WIDTH, HEIGHT);
    return out;
  };

  for (const start of START_IDS) {
    world.setRoute(startRoad(start));
    rider.visible = false;
    for (let i = 0; i < SETTLE || !world.ready; i++) {
      await nextRefresh();
      frame(1 / 60);
      await world.drawn();
    }
    const picture = await take();
    await savePicture(`${start}-${sky}`, picture);

    // their shadow has a layer of its own (riderShadow.ts)
    rider.visible = true;
    rider.traverse((o) => o.layers.disable(0));
    const { shade, left } = shadeOf(picture, await take());
    rider.traverse((o) => o.layers.enable(0));
    const sunny = left.length > LEAST;
    if (sunny) await savePicture(`${start}-${sky}-shade`, shade);
    lights[start] = lightAt(world, sunny ? left.sort((a, b) => a - b)[left.length >> 3] : 1);
  }
  world.dispose();
  canvas.remove();
  return lights;
}

/**
 * What a picture with a shadow has over one without: that, and nothing else, to lay over it. And how much of the light is
 * left (0…1) in each pixel of it.
 */
function shadeOf(without: OffscreenCanvas, withIt: OffscreenCanvas) {
  const shade = new OffscreenCanvas(WIDTH * SHADE, HEIGHT * SHADE);
  const g = shade.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  const [a, b] = [without, withIt].map((from) => {
    g.drawImage(from, 0, 0, shade.width, shade.height);
    return g.getImageData(0, 0, shade.width, shade.height);
  });
  const left: number[] = [];
  const light = (byte: number) => new THREE.Color().setRGB(byte / 255, 0, 0, THREE.SRGBColorSpace).r;
  for (let i = 0; i < a.data.length; i += 4) {
    const rgb = [0, 1, 2].map((c) => [a.data[i + c], b.data[i + c]]);
    // how much of it the shadow covers up: as much as it takes of the color that it takes the most of
    const k = i < a.data.length * GROUND ? 0 : Math.max(...rgb.map(([was, is]) => (was ? 1 - is / was : 0)));
    const there = k > 0.02;
    rgb.forEach(([was, is], c) => (b.data[i + c] = there ? Math.round((is - was * (1 - k)) / k) : 0));
    b.data[i + 3] = there ? Math.round(k * 255) : 0;
    if (k > FAINT) left.push(light(rgb[1][1]) / light(rgb[1][0]));
  }
  g.putImageData(b, 0, 0);
  return { shade, left };
}

/** As this repository keeps its files. */
const written = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

/** The light a rider stands in there, whose shadow leaves so much of it on the road (0…1). */
function lightAt(world: World, left: number): StartLight {
  const sun = world['sun'];
  const { hemi } = world['changing']!;
  const { dx, dz, grade } = routeAt(world.route, -RUN_UP_M);
  const { x, y, z } = sun.position.clone().normalize();
  const hex = (c: THREE.Color) => `#${c.getHexString()}`;
  // a cloud, or a tree, may take some of the sun before they do: the road says how much there is of it besides the light from above
  const shines = ((1 / left - 1) * hemi.intensity * hemi.color.g) / (y * sun.color.g);
  return {
    sky: hex(hemi.color),
    ground: hex(hemi.groundColor),
    around: +hemi.intensity.toFixed(2),
    sun: hex(sun.color),
    strength: +Math.min(sun.intensity, shines).toFixed(2),
    from: [x * dz - z * dx, y, x * dx + z * dz].map((v) => +v.toFixed(3)) as [number, number, number],
    rise: +(grade / 100).toFixed(4),
  };
}

try {
  const lights: Record<string, unknown> = {};
  for (const sky of SKIES) lights[sky] = await takeAll(sky);
  await send('light.json', written(lights));
  const { along } = finish(landsOf(startRoad(START_IDS[0]), GRID_HIGH_M));
  await send('seen.json', written(Object.fromEntries(START_IDS.map((start) => [start, seenFrom(start, along)]))));
  await send('done', '');
} catch (e) {
  await send('failed', String((e as Error).stack ?? e));
}
