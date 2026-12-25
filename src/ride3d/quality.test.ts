import { cheaper, detailFor, Pace, type Detail } from './quality';

/** every step Auto takes on a device that's always too slow */
function stepsDown(from: Detail, deviceRatio: number) {
  const steps = [from];
  for (let d = cheaper(from, deviceRatio); d; d = cheaper(d, deviceRatio)) steps.push(d);
  return steps.map((d) => `${d.quality} ${Math.min(deviceRatio, d.maxRatio)}`);
}

it('gives up effects first, then sharpness, then shadows and grass', () => {
  expect(stepsDown(detailFor('ultra'), 3)).toEqual(['ultra 2', 'high 2', 'high 1', 'low 1']);
});

it('has no sharpness to give up on an ordinary screen', () => {
  expect(stepsDown(detailFor('ultra'), 1)).toEqual(['ultra 1', 'high 1', 'low 1']);
});

/** `n` frames, every `each`th of them held up for a tenth of a second */
const framesOf = (sec: number, n: number, each = Infinity) => Array.from({ length: n }, (_, i) => (i % each === each - 1 ? 0.1 : sec));
/** how often Auto would step down over these */
const downs = (...frames: number[]) => {
  const pace = new Pace();
  return frames.filter((sec) => pace.add(sec)).length;
};

it('leaves it be at 40 a second, or held to 30 by the screen, and through hitches', () => {
  expect(downs(...framesOf(1 / 40, 2000))).toBe(0);
  expect(downs(...framesOf(1 / 30 + 0.0003, 2000))).toBe(0);
  expect(downs(...framesOf(1 / 45, 2000, 5))).toBe(0);
});

it('steps down where it stays under 30, but not for one slow stretch', () => {
  const slow = framesOf(1 / 25, 240);
  expect(downs(...slow, ...framesOf(1 / 50, 120), ...slow)).toBe(0);
  expect(downs(...slow, ...slow)).toBe(1);
});
