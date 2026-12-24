import { cheaper, detailFor, slowFrameSec, typicalFrame, type Detail } from './quality';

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

it('wants smoother frames to keep the effects than to keep the shadows', () => {
  expect(slowFrameSec('ultra')).toBeLessThan(slowFrameSec('high'));
  // but a steady 60 a second is always fast enough
  expect(slowFrameSec('ultra')).toBeGreaterThan(1 / 60);
});

/** `n` frames, `long` of them held up for a tenth of a second */
const framesOf = (sec: number, long: number, n = 240) => Array.from({ length: n }, (_, i) => (i < long ? 0.1 : sec));

it('keeps the effects through a few hitches', () => {
  const frames = framesOf(0.0175, 12);
  // on average they'd be too slow
  expect(frames.reduce((a, b) => a + b) / frames.length).toBeGreaterThan(slowFrameSec('ultra'));
  expect(typicalFrame(frames)).toBeLessThan(slowFrameSec('ultra'));
});

it('gives them up where most frames are slow', () => {
  expect(typicalFrame(framesOf(0.025, 0))).toBeGreaterThan(slowFrameSec('ultra'));
});
