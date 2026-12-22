import { cheaper, detailFor, slowFrameSec, type Detail } from './quality';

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
