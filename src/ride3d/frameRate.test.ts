import { FrameLog, GpuClock } from './frameRate';

const log = (...runs: [number, number][]) => {
  const l = new FrameLog();
  for (const [n, ms] of runs) for (let i = 0; i < n; i++) l.add(1, ms);
  return l;
};

describe('the frame rate over a ride', () => {
  it('is the same three ways when every frame takes as long', () => {
    const r = log([600, 20]).rates(1)!;
    expect(r.now).toBeCloseTo(50);
    expect(r.average).toBeCloseTo(50);
    expect(r.low).toBeCloseTo(50);
  });

  it('averages over time, so slow frames weigh as long as they lasted', () => {
    // a second of each: 100 frames and 10
    expect(log([100, 10], [10, 100]).rates(1)!.average).toBeCloseTo(55);
  });

  it('the 1% low is the slowest one frame in a hundred', () => {
    // 1000 frames, 10 of them the slowest: 5 at 100 ms and 5 at 50 ms
    const r = log([990, 10], [5, 100], [5, 50]).rates(1)!;
    expect(r.low).toBeCloseTo(1000 / 75);
  });

  it('now is the last second only', () => {
    const r = log([100, 100], [200, 10]).rates(1)!;
    expect(r.now).toBeCloseTo(100);
    expect(r.average).toBeLessThan(30);
  });

  it('a stall longer than a second still counts for all it took', () => {
    expect(log([1, 3000]).rates(1)!.low).toBeCloseTo(1 / 3);
  });

  it('starts again with each ride', () => {
    const l = log([100, 100]);
    l.add(2, 10);
    expect(l.rates(1)).toBeNull();
    expect(l.rates(2)!.average).toBeCloseTo(100);
  });

  it('while paused, now goes on and the average and 1% low stay as they were', () => {
    const l = log([600, 20]);
    for (let i = 0; i < 60; i++) l.add(1, 33, true);
    const r = l.rates(1)!;
    expect(r.now).toBeCloseTo(1000 / 33);
    expect(r.average).toBeCloseTo(50);
    expect(r.low).toBeCloseTo(50);
  });

  it('a ride paused from its first frame has a now, but no average yet', () => {
    const l = new FrameLog();
    l.add(1, 33, true);
    expect(l.rates(1)).toEqual({ now: 1000 / 33, average: null, low: null });
  });

  it('says what frames took the app and the graphics card, now and over the ride, but not while paused', () => {
    const l = log([1, 20]);
    expect(l.work(1)).toEqual({ js: null, gpu: null });
    for (let i = 0; i < 198; i++) l.tookJs(1, 10);
    for (const ms of [80, 100]) l.tookJs(1, ms);
    for (const ms of [12, 20]) l.tookGpu(1, ms);
    for (let i = 0; i < 30; i++) l.tookJs(1, 4, true);
    const { js, gpu } = l.work(1);
    expect(js!.now).toBeCloseTo(4);
    expect(js!.average).toBeCloseTo((198 * 10 + 180) / 200);
    expect(js!.slow).toBeCloseTo(90);
    expect(gpu).toEqual({ now: 16, average: 16 });
    // nor of another ride
    l.tookJs(2, 500);
    expect(l.work(1).js!.slow).toBeCloseTo(90);
    expect(l.work(2).js).toBeNull();
  });

  it('has nothing to say before the first frame', () => {
    expect(new FrameLog().rates(1)).toBeNull();
  });
});

it('times the graphics card without the wait for the frame before', async () => {
  let now = 0;
  const took: number[] = [];
  const clock = new GpuClock();
  const done: (() => void)[] = [];
  const frame = () => clock.frame(() => new Promise<void>((r) => done.push(r)), (ms) => took.push(ms), 250, () => now);
  const rest = () => new Promise((r) => setTimeout(r));
  // handed over 10 ms apart, and each takes 30
  frame();
  now = 10;
  frame();
  now = 20;
  frame();
  expect(done).toHaveLength(2);
  now = 30;
  done[0]();
  await rest();
  now = 60;
  done[1]();
  await rest();
  expect(took).toEqual([30]);
  // not again until a while later
  frame();
  expect(done).toHaveLength(2);
  now = 251;
  frame();
  expect(done).toHaveLength(3);
});
