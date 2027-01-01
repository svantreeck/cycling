import * as THREE from 'three/webgpu';
import { drop, openCard } from './card';
import { pretend, refresh } from './pretend';
import { quiet } from './quiet';
import { breathe } from './steps';
import { Picture } from './studio';

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => void vi.useRealTimers());

/** with a graphics card that hasn't worked out anything yet */
const fresh = (run: () => Promise<void>) =>
  pretend(async () => {
    drop((await openCard()).device);
    await run();
  });
/** Have the next one take its time: what it's asked to work out is ready once it's called. */
function slow() {
  const { gpu } = navigator as unknown as { gpu: { requestAdapter(): Promise<{ requestDevice(): Promise<GPUDevice> }> } };
  const { requestAdapter } = gpu;
  const ready: (() => void)[] = [];
  gpu.requestAdapter = async () => {
    const adapter = await requestAdapter();
    const requestDevice = async () => {
      const device = await adapter.requestDevice();
      const { createRenderPipelineAsync: make } = device;
      device.createRenderPipelineAsync = (d) => new Promise((ok) => ready.push(() => ok(make(d))));
      return device;
    };
    return { ...adapter, requestDevice };
  };
  return ready;
}

/** a canvas on the page, and what's done to it */
function sheet() {
  const canvas = document.createElement('canvas');
  const card = canvas.getContext('webgpu') as unknown as object;
  const [copied, own] = [vi.fn(), { configure: vi.fn(), unconfigure: vi.fn() }];
  const contexts: Record<string, object> = { '2d': { clearRect() {}, drawImage: copied }, webgpu: new Proxy(own, { get: (o, k) => Reflect.get(o, k) ?? Reflect.get(card, k) }) };
  return Object.assign(canvas, { width: 224, height: 156, getContext: (kind: string) => contexts[kind], copied, own });
}
const shot = (mat: THREE.Material = new THREE.MeshLambertMaterial()) => ({ scene: new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), mat)), camera: new THREE.PerspectiveCamera() });

/** the screen is refreshed once, and all that waited for it goes on */
async function next() {
  await breathe();
  refresh();
  await breathe();
}
/** Let go of these. Nobody wants a picture for a while then. */
function leave(...all: Picture[]) {
  for (const p of all) p.dispose();
  vi.runAllTimers();
}

it('takes one picture that keeps still at each refresh of the screen, and only then has it put together', () =>
  pretend(async () => {
    const posed: string[] = [];
    const wanted = (name: string, moves = false) => {
      const canvas = sheet();
      return { canvas, picture: new Picture(canvas, () => (posed.push(name), shot()), moves) };
    };
    const [a, b, rider] = [wanted('a'), wanted('b'), wanted('rider', true)];
    for (const { picture } of [a, b, rider]) void picture.draw();
    await breathe();
    expect(posed).toEqual([]);
    await next();
    // one that moves doesn't have to wait for its turn
    expect(posed).toEqual(['a', 'rider']);
    for (let i = 0; i < 4; i++) await next();
    expect(posed).toContain('b');
    expect([a, b].map(({ canvas }) => canvas.copied.mock.calls.length)).toEqual([1, 1]);
    // and is drawn right onto its canvas
    expect(rider.canvas.copied).not.toHaveBeenCalled();
    expect(rider.canvas.own.configure).toHaveBeenCalledOnce();
    leave(a.picture, b.picture, rider.picture);
  }));

it('goes before what nobody is waiting for, until each picture has been there once', () =>
  pretend(async () => {
    const all = [sheet(), sheet(), sheet()].map((canvas) => ({ canvas, picture: new Picture(canvas, () => shot()) }));
    const there: number[] = [];
    const wait = () => void quiet().then(() => there.push(all.filter(({ canvas }) => canvas.copied.mock.calls.length).length));
    for (const { picture } of all) void picture.draw();
    await breathe();
    wait();
    for (let i = 0; i < 6; i++) await next();
    expect(there).toEqual([3]);
    void all[0].picture.draw();
    wait();
    await next();
    await breathe();
    expect(there).toEqual([3, 3]);
    leave(...all.map(({ picture }) => picture));
  }));

it('never shows a picture with something missing, and takes the others meanwhile', () =>
  fresh(async () => {
    const ready = slow();
    const give = () => ready.splice(0).forEach((it) => it());
    const [quick, late] = [sheet(), sheet()];
    const [first, second] = [new Picture(quick, () => shot()), new Picture(late, () => shot(new THREE.MeshBasicMaterial({ transparent: true })))];
    void first.draw();
    for (let i = 0; i < 6; i++) {
      await next();
      give();
    }
    expect(quick.copied).toHaveBeenCalledOnce();
    const there = vi.fn();
    void second.draw().then(there);
    await next();
    await next();
    expect(ready).toHaveLength(1);
    void first.draw();
    await next();
    expect(quick.copied).toHaveBeenCalledTimes(2);
    expect(late.copied).not.toHaveBeenCalled();
    expect(there).not.toHaveBeenCalled();
    // it's the card that this one is waiting for, so whatever else there is can go on
    const time = vi.fn();
    void quiet().then(time);
    await next();
    await breathe();
    expect(time).toHaveBeenCalledOnce();
    give();
    await next();
    await next();
    expect(late.copied).toHaveBeenCalledOnce();
    expect(there).toHaveBeenCalledOnce();
    leave(first, second);
  }));

it('draws at once what the graphics card has worked out before', () =>
  fresh(async () => {
    const one = async () => {
      const canvas = sheet();
      const picture = new Picture(canvas, () => shot());
      let refreshes = 0;
      const done = picture.draw();
      for (; !canvas.copied.mock.calls.length; refreshes++) await next();
      await done;
      leave(picture);
      // and it's closed
      await breathe();
      return refreshes;
    };
    expect(await one()).toBeGreaterThan(1);
    expect(await one()).toBe(1);
  }));

it('keeps what is on a canvas for whoever is next on it, and lets go of it after the last', () =>
  pretend(async () => {
    const canvas = sheet();
    const a = new Picture(canvas, () => shot(), true);
    void a.draw();
    for (let i = 0; i < 4; i++) await next();
    // in other clothes
    a.dispose();
    const b = new Picture(canvas, () => shot(), true);
    vi.advanceTimersByTime(100);
    expect(canvas.own.unconfigure).not.toHaveBeenCalled();
    b.dispose();
    vi.advanceTimersByTime(100);
    expect(canvas.own.unconfigure).toHaveBeenCalledOnce();
    vi.runAllTimers();
  }));

it('gives back what it draws on when it has nothing to do, and has it again for the next', () =>
  fresh(async () => {
    const { device } = await openCard();
    const { createTexture } = device;
    let there = 0;
    device.createTexture = (how) => {
      there++;
      return Object.assign(createTexture.call(device, how), { destroy: () => there-- });
    };
    const canvas = sheet();
    const one = new Picture(canvas, () => shot());
    const take = async () => {
      void one.draw();
      for (let i = 0; i < 4; i++) await next();
      return there;
    };
    const drawing = await take();
    vi.advanceTimersByTime(1000);
    expect(there).toBeLessThan(drawing);
    expect(await take()).toBe(drawing);
    expect(canvas.copied).toHaveBeenCalledTimes(2);
    leave(one);
  }));

it('gives back what it has on the graphics card once nobody has wanted a picture for a while', () =>
  pretend(async () => {
    const set = shot();
    const gone = vi.fn();
    (set.scene.children[0] as THREE.Mesh).geometry.addEventListener('dispose', gone);
    const a = new Picture(sheet(), () => set);
    void a.draw();
    for (let i = 0; i < 4; i++) await next();
    a.dispose();
    vi.advanceTimersByTime(1000);
    // on to the next page
    const b = new Picture(sheet(), () => set);
    vi.runAllTimers();
    await breathe();
    expect(gone).not.toHaveBeenCalled();
    leave(b);
    await breathe();
    expect(gone).toHaveBeenCalledOnce();
  }));

it('goes on when the page gives a canvas that is drawn on another size', () =>
  fresh(async () => {
    const { device } = await openCard();
    const { createTexture } = device;
    // what it's drawn on, before that's put on the canvas
    let sheets = new Set<string>();
    device.createTexture = (d) => {
      const { width, height } = d.size as GPUExtent3DDict;
      if (d.format === 'rgba16float') sheets.add(`${width} x ${height}`);
      return createTexture.call(device, d);
    };
    const canvas = sheet();
    const picture = new Picture(canvas, () => shot(), true);
    const draw = async () => {
      const done = picture.draw();
      for (let i = 0; i < 4; i++) await next();
      await done;
    };
    await draw();
    await draw();
    expect([...sheets]).toEqual(['224 x 156']);
    sheets = new Set();
    Object.assign(canvas, { width: 180, height: 126 });
    await draw();
    await draw();
    expect([...sheets]).toEqual(['180 x 126']);
    leave(picture);
  }));
