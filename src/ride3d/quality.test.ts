import { cheaper, detailFor, levelName, Pace, type Detail, picturedAs } from './quality';

/** every step Auto takes on a device that's always too slow */
function stepsDown(from: Detail, deviceRatio: number) {
  const steps = [from];
  for (let d = cheaper(from, deviceRatio); d; d = cheaper(d, deviceRatio)) steps.push(d);
  return steps.map((d) => `${d.quality} ${Math.min(deviceRatio, d.maxRatio)}`);
}

it('gives up effects first, then sharpness, then shadows and grass', () => {
  expect(stepsDown(detailFor('ultra'), 3)).toEqual(['ultra 2', 'medium 2', 'medium 1', 'low 1']);
});

it('has no sharpness to give up on an ordinary screen', () => {
  expect(stepsDown(detailFor('ultra'), 1)).toEqual(['ultra 1', 'medium 1', 'low 1']);
});

const framesOf = (sec: number, n: number) => new Array<number>(n).fill(sec);
/** what Auto settles on, step by step, where a frame takes `sec` for the detail it's drawn with */
function settles(sec: (d: Detail) => number, n = 6000) {
  const pace = new Pace();
  let detail = detailFor('ultra');
  const steps: string[] = [];
  for (let i = 0; i < n; i++) {
    const next = pace.add(sec(detail), detail, 2);
    if (next) steps.push(`${(detail = next).quality} ${detail.share}`);
  }
  return steps;
}

it('leaves it be at 55 a second, and through hitches', () => {
  expect(settles(() => 1 / 55)).toEqual([]);
  let i = 0;
  expect(settles(() => (i++ % 5 ? 1 / 55 : 0.1))).toEqual([]);
});

it('draws the scene smaller where it is not smooth, no more than it takes, and keeps everything in it', () => {
  // most of the time goes into the pixels
  const took = (full: number) => (d: Detail) => full * (0.35 + 0.65 * d.share ** 2);
  expect(settles(took(1 / 45))).toEqual(['ultra 0.77']);
  expect(settles(took(1 / 36))).toEqual(['ultra 0.77', 'ultra 0.67']);
  expect(settles(took(1 / 31))).toEqual(['ultra 0.77', 'ultra 0.67']);
});

it('draws it full size again when the screen holds it to 30 whatever it does', () => {
  expect(settles(() => 1 / 30 + 0.0003)).toEqual(['ultra 0.77', 'ultra 0.67', 'ultra 1']);
});

it('does without the effects only where it stays under 30 even then', () => {
  expect(settles((d) => (d.quality === 'ultra' ? 0.03 + 0.02 * d.share : 1 / 55))).toEqual(['ultra 0.77', 'ultra 0.67', 'medium 1']);
});

it('takes no notice of one slow stretch', () => {
  const pace = new Pace();
  const slow = framesOf(1 / 25, 240);
  expect([...slow, ...framesOf(1 / 55, 120), ...slow].map((sec) => pace.add(sec, detailFor('ultra'), 2)).filter(Boolean)).toEqual([]);
});

it('draws High as Ultra is, only smaller, and Auto no bigger than it has found it can', () => {
  const ultra = detailFor('ultra');
  const drawn = (graphics: 'auto' | 'high' | 'ultra', auto = 1, smooth = true) => picturedAs(ultra, auto, { graphics, smooth });
  expect(drawn('ultra')).toEqual({ ...ultra, share: 1, smooth: true });
  expect(drawn('high', 1, false)).toEqual({ ...ultra, share: 0.77, smooth: false });
  expect([1, 0.77, 0.67].map((auto) => drawn('auto', auto).share)).toEqual([1, 0.77, 0.67]);
  // what Auto found is Auto's
  expect(drawn('ultra', 0.67).share).toBe(1);
  const medium = detailFor('medium');
  expect(picturedAs(medium, 0.77, { graphics: 'auto', smooth: true })).toEqual(medium);
  expect([ultra, drawn('high'), medium, detailFor('low')].map(levelName)).toEqual(['Ultra', 'High', 'Medium', 'Low']);
});
