/**
 * Dev-only route inspector (route-check.html, not part of the build): builds one route's world and puts the rider
 * anywhere on it, so a script can screenshot whole loops looking for visual problems.
 *
 *   /route-check.html?route=emberwood&d=4200&cam=flow&sky=dusk&quality=high
 *
 * window.show(d, cam) moves the rider without rebuilding the world; window.ready is true once it's built.
 */
import { getRoute, isRouteId, routeAt } from '../game/routes';
import { CAMERA_MODES, type CameraMode } from '../store/persistence';
import { wallsAhead, type TrailPt } from './walls';
import { World } from './world';

const q = new URLSearchParams(location.search);
const route = getRoute(isRouteId(q.get('route')) ? (q.get('route') as never) : 'emberwood');
const canvas = document.getElementById('c') as HTMLCanvasElement;
const info = document.getElementById('info')!;
const t0 = performance.now();
const world = new World(canvas, route, {
  theme: q.get('sky') === 'day' ? 'day' : 'dusk',
  camera: 'flow',
  kitColor: q.get('kit') ?? '#e0573b',
  level: +(q.get('level') ?? 14),
  quality: q.get('quality') === 'low' ? 'low' : 'high',
});
const buildMs = Math.round(performance.now() - t0);
world.resize(innerWidth, innerHeight);

/** `ghostM` puts the ghost that many metres ahead (+) or behind (−) */
function show(d: number, cam: CameraMode = 'flow', ghostM?: number) {
  world.setCamera(CAMERA_MODES.includes(cam) ? cam : 'flow');
  // a believable ride: Sim walls ahead and a trail behind
  const trail: TrailPt[] = [];
  for (let x = d - 90; x <= d; x += 2) {
    const g = routeAt(route, x).grade;
    trail.push({ d: x, frac: 0.75 + 0.1 * Math.sin(x / 9), color: '#2ecc71', wallFrac: Math.max(0.08, g / 10), wallColor: '#9ccc65' });
  }
  const walls = wallsAhead({ route, d, v: 8, ftp: 240 });
  // a few frames so the camera settles and the walls are built
  for (let i = 0; i < 4; i++) world.frame(0.06, { d, v: 8, cadence: 88, powerFrac: 0.8, powerColor: '#2ecc71', walls, trail, ghost: ghostM == null ? null : { d: d + ghostM, v: 9, opacity: 1 } });
  const lap = ((d % route.lengthM) + route.lengthM) % route.lengthM;
  info.textContent = `${route.name} · d ${Math.round(d)} m (lap pos ${Math.round(lap)}) · ${cam} · built in ${buildMs} ms`;
}

/**
 * Render many views into one contact sheet (a 2D canvas over the page), `cols` wide, each tile `w`×`h`, labelled.
 * Each view is copied out right after it's drawn, so the WebGL canvas needn't keep its buffer.
 */
function sheet(views: [number, CameraMode, number?][], cols = 4, w = 400, h = 260) {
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
  views.forEach(([d, cam, ghostM], i) => {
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
  });
  return [out.width, out.height];
}

/**
 * Close-ups of the rider at each level: one row per level, one column per angle (side, behind, three-quarter front),
 * on a flat stretch of road, pedalling.
 */
function riderSheet(rows: { level: number; kit: string; label: string }[], w = 360, h = 260) {
  const angles: [string, number, number, number][] = [
    // name, metres along the road (+ ahead), metres to the side (+ right), height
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
  rows.forEach((r, j) => {
    world.setRider(r.kit, r.level);
    for (let i = 0; i < 8; i++) world.frame(0.05, { d, v: 9, cadence: 90, powerFrac: 0, powerColor: '#000', walls: [], trail: [] });
    angles.forEach(([name, along, side, up], i) => {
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
    });
  });
  return [out.width, out.height];
}

/** A close-up of each landmark (or those of one kind), seen from above and in front, between it and the road. */
function poiSheet(kind?: string, cols = 4, w = 400, h = 280) {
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
  items.forEach((p, i) => {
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
  });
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
