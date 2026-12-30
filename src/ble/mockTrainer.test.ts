import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MockTrainer } from './mockTrainer';
import type { TrainerSample } from './trainer';

let watts = 0;
let last: TrainerSample;
let trainer: MockTrainer;

beforeEach(async () => {
  vi.useFakeTimers();
  watts = 200;
  trainer = new MockTrainer(() => watts);
  trainer.onSample((s) => (last = s));
  await trainer.connect();
});
afterEach(async () => {
  await trainer.disconnect();
  vi.useRealTimers();
});

const near = (w: number) => {
  vi.advanceTimersByTime(15_000);
  expect(Math.abs(last.power - w)).toBeLessThanOrEqual(w * 0.03);
};

it('holds the watts it was given, at 90 rpm', async () => {
  near(200);
  expect(last.cadence).toBe(90);
  watts = 1000;
  near(1000);
  expect(last.cadence).toBe(90);
});

it('holds the target in ERG, and its own watts again after', async () => {
  await trainer.setErgPower(310);
  near(310);
  await trainer.setFreeRide();
  near(200);
});

it('stands still at 0 W, in ERG too', async () => {
  near(200);
  watts = 0;
  near(0);
  await trainer.setErgPower(310);
  near(0);
  expect(last).toMatchObject({ cadence: 0, speedKph: 0 });
});
