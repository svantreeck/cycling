/**
 * graphics-test.html?ride: a frame drawn as fast as it goes takes an iPad much less than one in a ride. This finds out what
 * makes the difference: keeping step with the screen, what lies over the picture in a ride, or getting warm after minutes of it.
 * It rides with the scene drawn as the app does there unless told otherwise (settings.ts), at full size with ?ride=full, or at
 * 77% and made bigger with ?ride=77.
 */
import { GpuClock } from './frameRate';
import type { World } from './world';

/** the wooded north shore of Silvermere (m), and how fast to ride along it (m/s) */
const FROM_M = 2500;
const SPEED = 9;
/** how long for each way of drawing, and then for each stretch of riding on (s), and how many of those */
const EACH_SEC = 8;
const LAPS = 5;
const LAP_SEC = 60;
/** the first moments don't count: everything there is still coming into view (s) */
const SETTLE_SEC = 2;
const TIME_GPU_MS = 250;

export interface Row {
  name: string;
  fps?: number;
  frame: number;
  app?: number;
  gpu?: number;
}

/** the middle one, so that a hitch doesn't count */
export const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Panels, letters and buttons like those of a ride (RideHud), with numbers that change as often. */
function panels() {
  const edge = '0 0 3px rgba(14,9,26,.75), 0 2px 8px rgba(14,9,26,.5), 0 2px 26px rgba(14,9,26,.4)';
  const panel = 'position:absolute;background:rgba(22,16,34,.8);border:1px solid rgba(255,213,79,.25);border-radius:14px;box-shadow:0 10px 30px rgba(6,3,14,.35);padding:14px;box-sizing:border-box';
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-variant-numeric:tabular-nums';
  el.innerHTML = `
    <div style="${panel};left:16px;top:16px;width:300px;height:340px"><p>Silvermere Falls</p>${'<p>Complete the loop <b data-n></b></p>'.repeat(4)}</div>
    <div style="${panel};left:16px;bottom:16px;width:420px;height:180px"><p><b data-n></b> rpm</p><p><b data-n></b> mph</p></div>
    <div style="${panel};right:16px;bottom:16px;width:178px;height:178px;border-radius:50%"></div>
    <div style="position:absolute;top:3%;left:50%;transform:translateX(-50%);font-size:6rem;font-weight:900;line-height:1;text-shadow:${edge}"><span data-n></span></div>
    ${[160, 265, 330, 390, 450].map((y) => `<div style="${panel};right:16px;top:${y}px;width:52px;height:52px"></div>`).join('')}`;
  document.body.append(el);
  const numbers = [...el.querySelectorAll('[data-n]')];
  const change = setInterval(() => numbers.forEach((n) => (n.textContent = String(180 + Math.round(Math.random() * 60)))), 250);
  return () => {
    clearInterval(change);
    el.remove();
  };
}

/** Ride `sec` seconds along the shore, a frame for each refresh of the screen, as the app does. */
async function inStep(world: World, name: string, sec: number, going: Promise<never>): Promise<Row> {
  const [gaps, app, gpu]: number[][] = [[], [], []];
  const clock = new GpuClock();
  const next = () => Promise.race([new Promise<number>(requestAnimationFrame), going]);
  const began = await next();
  for (let last = began; ; ) {
    const now = await next();
    const [t, gap] = [(now - began) / 1000, now - last];
    last = now;
    if (t > sec) break;
    const from = performance.now();
    world.frame(Math.min(0.1, gap / 1000), { d: FROM_M + t * SPEED, v: SPEED, cadence: 88, powerFrac: 0.8, target: null, grades: [], guide: [] });
    const counts = t > SETTLE_SEC;
    if (counts) {
      gaps.push(gap);
      app.push(performance.now() - from);
    }
    clock.frame(() => world.drawn(), (ms) => counts && gpu.push(ms), TIME_GPU_MS);
  }
  const mean = gaps.reduce((a, x) => a + x, 0) / gaps.length;
  return { name, fps: 1000 / mean, frame: mean, app: middle(app), gpu: middle(gpu) };
}

/** `flatOut`: how long a frame takes there with the next always ready (ms). `show` what's found so far, or hide it while it would be in the way. `full`: ride at full size. */
export async function rideTest(world: World, { full, flatOut, show, going }: { full: boolean; flatOut: (d: number) => Promise<number>; show: (doing: string | null, rows: Row[]) => void; /** rejects once there's no going on */ going: Promise<never> }) {
  const rows: Row[] = [];
  const quick = async (name: string) => rows.push({ name, frame: await flatOut(FROM_M) });
  const draw = (atFull: boolean) => world.setDetail({ ...world.detail, share: atFull ? 1 : 0.77, smooth: true });
  draw(full);
  await quick('as fast as it goes');
  show(null, rows);
  rows.push(await inStep(world, 'in step with the screen', EACH_SEC, going));
  let away = panels();
  rows.push(await inStep(world, "with a ride's panels on top", EACH_SEC, going));
  away();
  draw(!full);
  rows.push(await inStep(world, `${full ? 'at 77%' : 'at full size'}, without the panels`, EACH_SEC, going));
  draw(full);
  for (let i = 1; i <= LAPS; i++) {
    show(`Riding on, to see whether it slows down as it gets warm: minute ${i} of ${LAPS}. Please leave the screen on.`, rows);
    // long enough to be read
    await new Promise((r) => setTimeout(r, 1500));
    show(null, rows);
    away = panels();
    rows.push(await inStep(world, `minute ${i} at ${full ? 'full size' : '77%'}, with the panels`, LAP_SEC, going));
    away();
  }
  await quick('as fast as it goes, at the end');
  show('Done: a screenshot of this is all that is needed.', rows);
}
