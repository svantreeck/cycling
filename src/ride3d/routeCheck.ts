/**
 * Dev-only route inspector (route-check.html, not part of the build): builds one route's world and puts the rider
 * anywhere on it, so a script can screenshot whole loops looking for visual problems.
 *
 *   /route-check.html?route=emberwood&d=4200&cam=flow&sky=dusk&quality=ultra
 *   /route-check.html?route=world&start=valley&turns=0&d=6300
 *   &plain leaves the land out of the water, as on an iPad
 *
 * window.show(d, cam) moves the rider without rebuilding the world; window.ready is true once it's built.
 */
import '../fastArrays';
import { defaultCosmetics, lookOf, type Look } from '../game/look';
import { isRouteId, routeAt } from '../game/routes';
import { isStartId, routeOf } from '../game/world/trip';
import { CAMERA_MODES, type CameraMode } from '../settings';
import { gradeAhead, type GuideSeg } from './guide';
import { finish } from './steps';
import { World } from './world';

const q = new URLSearchParams(location.search);
const lookAt = (level: number, kit: string, own: Partial<Look> = {}): Look => ({ ...lookOf({ ...defaultCosmetics(), kitColor: kit }, level), ...own });
/** `start` and `turns` (junctions to take the other way, by number: 1,2) are for route=world */
const start = q.get('start');
const trip = { start: isStartId(start) ? start : 'town' as const, switched: (q.get('turns') ?? '').split(',').filter(Boolean).map(Number) };
const route = routeOf({ routeId: isRouteId(q.get('route')) ? (q.get('route') as never) : 'emberwood', trip });
const canvas = document.getElementById('c') as HTMLCanvasElement;
const info = document.getElementById('info')!;
const t0 = performance.now();
const world = new World(canvas, route, {
  theme: q.get('sky') === 'day' ? 'day' : 'dusk',
  camera: 'flow',
  look: lookAt(+(q.get('level') ?? 14), q.get('kit') ?? '#e0573b'),
  oldGraphics: q.has('gl'),
  plainWater: q.has('plain'),
  quality: q.get('quality') === 'low' ? 'low' : q.get('quality') === 'ultra' ? 'ultra' : 'high',
});
await world.start();
finish(world.build());
const buildMs = Math.round(performance.now() - t0);
world.resize(innerWidth, innerHeight);

/** `ghostM` puts the ghost that many meters ahead (+) or behind (−), and `pacerM` the pacer; `guide` paints targets along the edges */
function show(d: number, cam: CameraMode = 'flow', ghostM?: number, guide: GuideSeg[] = [], pacerM?: number) {
  world.setCamera(CAMERA_MODES.includes(cam) ? cam : 'flow');
  // a few frames so the camera and the power settle
  for (let i = 0; i < 4; i++) world.frame(i ? 0.06 : 5, { d, v: 8, cadence: 88, powerFrac: 0.85, target: guide[0]?.frac ?? null, grades: gradeAhead(route, d), guide, ghost: ghostM == null ? null : { d: d + ghostM, v: 9, opacity: 1 }, pacer: pacerM == null ? null : { d: d + pacerM, l: Math.abs(pacerM) < 1.9 ? -1.15 : -0.6, v: 8, there: 1 } });
  const lap = ((d % route.lengthM) + route.lengthM) % route.lengthM;
  info.textContent = `${route.name} · d ${Math.round(d)} m (lap pos ${Math.round(lap)}) · ${cam} · built in ${buildMs} ms`;
}

/** The page takes a new picture once per refresh of the screen, and copying it gives the last one that was finished. */
const refresh = () => new Promise(requestAnimationFrame);

/**
 * Render many views into one contact sheet (a 2D canvas over the page), `cols` wide, each tile `w`×`h`, labeled.
 * Each view is copied out right after it's drawn, so the canvas needn't keep its buffer.
 */
async function sheet(views: [number, CameraMode, number?][], cols = 4, w = 400, h = 260) {
  const rows = Math.ceil(views.length / cols);
  let out = document.getElementById('sheet') as HTMLCanvasElement | null;
  if (!out) {
    out = document.createElement('canvas');
    out.id = 'sheet';
    out.style.cssText = 'position:fixed;left:0;top:0;width:auto;height:auto;z-index:5';
    document.body.appendChild(out);
  }
  out.width = cols * w;
  out.height = rows * h;
  const g = out.getContext('2d')!;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  world.renderer.setPixelRatio(1);
  world.resize(w, h);
  for (const [i, [d, cam, ghostM]] of views.entries()) {
    await refresh();
    show(d, cam, ghostM);
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    g.drawImage(world.renderer.domElement, x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(x, y, 150, 20);
    g.fillStyle = '#fff';
    g.font = '600 12px system-ui';
    g.fillText(`${Math.round(d)} m · ${cam}`, x + 6, y + 14);
    g.strokeStyle = '#000';
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  return [out.width, out.height];
}

/**
 * Close-ups of the rider at each level: one row per level, one column per angle (side, behind, three-quarter front),
 * on a flat stretch of road, pedaling.
 */
async function riderSheet(rows: { level: number; kit: string; label: string; own?: Partial<Look> }[], w = 360, h = 260) {
  const angles: [string, number, number, number][] = [
    // name, meters along the road (+ ahead), meters to the side (+ right), height
    ['side', 0, 4.2, 1.2],
    ['behind', -4.6, 0.6, 1.7],
    ['front ¾', 3.4, -2.6, 1.5],
  ];
  let out = document.getElementById('sheet') as HTMLCanvasElement | null;
  if (!out) {
    out = document.createElement('canvas');
    out.id = 'sheet';
    out.style.cssText = 'position:fixed;left:0;top:0;width:auto;height:auto;z-index:5';
    document.body.appendChild(out);
  }
  out.width = angles.length * w;
  out.height = rows.length * h;
  const g = out.getContext('2d')!;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  world.renderer.setPixelRatio(1);
  world.resize(w, h);
  const d = +(q.get('d') ?? 200);
  const p = routeAt(route, d);
  const ahead = routeAt(route, d + 1);
  const fx = ahead.x - p.x;
  const fz = ahead.z - p.z;
  const fl = Math.hypot(fx, fz) || 1;
  const [ux, uz] = [fx / fl, fz / fl];
  // right of the direction of travel (y up)
  const [rx, rz] = [-uz, ux];
  for (const [j, r] of rows.entries()) {
    await refresh();
    world.setRider(lookAt(r.level, r.kit, r.own));
    for (let i = 0; i < 8; i++) world.frame(0.05, { d, v: 9, cadence: 90, powerFrac: null, target: null, grades: [], guide: [] });
    for (const [i, [name, along, side, up]] of angles.entries()) {
      await refresh();
      world.camera.position.set(p.x + ux * along + rx * side, p.y + up, p.z + uz * along + rz * side);
      world.camera.fov = 40;
      world.camera.updateProjectionMatrix();
      world.camera.lookAt(p.x, p.y + 0.85, p.z);
      world.renderer.render(world.scene, world.camera);
      const x = i * w;
      const y = j * h;
      g.drawImage(world.renderer.domElement, x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(x, y, 230, 20);
      g.fillStyle = '#fff';
      g.font = '600 12px system-ui';
      g.fillText(`${r.label} · ${name}`, x + 6, y + 14);
      g.strokeStyle = '#000';
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }
  return [out.width, out.height];
}

/** A close-up of each landmark (or those of one kind), seen from above and in front, between it and the road. */
async function poiSheet(kind?: string, cols = 4, w = 400, h = 280) {
  const items = world.plan.filter((p) => !kind || p.kind === kind);
  let out = document.getElementById('sheet') as HTMLCanvasElement | null;
  if (!out) {
    out = document.createElement('canvas');
    out.id = 'sheet';
    out.style.cssText = 'position:fixed;left:0;top:0;width:auto;height:auto;z-index:5';
    document.body.appendChild(out);
  }
  out.width = cols * w;
  out.height = Math.ceil(items.length / cols) * h;
  const g = out.getContext('2d')!;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  world.renderer.setPixelRatio(1);
  world.resize(w, h);
  for (const [i, p] of items.entries()) {
    await refresh();
    show(p.d, 'flow');
    const fx = Math.sin(p.rot);
    const fz = Math.cos(p.rot);
    const dist = p.r * 1.6 + 25;
    world.camera.position.set(p.x + fx * dist - fz * dist * 0.4, p.y + dist * 0.5, p.z + fz * dist + fx * dist * 0.4);
    world.camera.fov = 50;
    world.camera.updateProjectionMatrix();
    world.camera.lookAt(p.x, p.y + 4, p.z);
    world.renderer.render(world.scene, world.camera);
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    g.drawImage(world.renderer.domElement, x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(x, y, 170, 20);
    g.fillStyle = '#fff';
    g.font = '600 12px system-ui';
    g.fillText(`${p.kind} · ${Math.round(p.d)} m`, x + 6, y + 14);
  }
  return [out.width, out.height];
}

declare global {
  interface Window {
    poiSheet: typeof poiSheet;
    world: World;
    riderSheet: typeof riderSheet;
    sheet: typeof sheet;
    show: typeof show;
    ready: boolean;
    routeLength: number;
  }
}
window.show = show;
window.sheet = sheet;
window.poiSheet = poiSheet;
window.world = world;
window.riderSheet = riderSheet;
window.routeLength = route.lengthM;
show(+(q.get('d') ?? 0), (q.get('cam') as CameraMode) ?? 'flow');
window.ready = true;
