import { BIKE_M } from '../game/pacer';
import { pacerKit } from './pacerModel';
import { PacerView } from './pacerView';

const DT = 1 / 60;
const at = (gap: number) => ({ dt: DT, d: 100, routeD: 100, paused: false, pacer: { d: 100 + BIKE_M + gap, mps: 8 } });
const settle = (v: PacerView, gap: number, sec = 4) => {
  let s = v.step(at(gap));
  for (let t = 0; t < sec; t += DT) s = v.step(at(gap));
  return s!;
};

describe('the pacer in the scene', () => {
  it('fades in, and out again when sent off', () => {
    const v = new PacerView();
    expect(v.step(at(3))!.there).toBeLessThan(0.1);
    expect(settle(v, 3).there).toBe(1);
    const gone = { ...at(3), pacer: null };
    expect(v.step(gone)!.there).toBeLessThan(1);
    for (let i = 0; i < 60; i++) v.step(gone);
    expect(v.step(gone)).toBeNull();
  });

  it('moves as one with you, whatever the drawn distance does between readings', () => {
    const v = new PacerView();
    settle(v, 1);
    const a = v.step({ ...at(1), d: 101 })!;
    const b = v.step({ ...at(1), d: 101.4 })!;
    expect(b.d - a.d).toBeCloseTo(0.4, 5);
  });

  it('rides to your left, and moves over before you overlap', () => {
    const v = new PacerView();
    expect(settle(v, 1).l).toBeCloseTo(-0.6, 2);
    expect(settle(v, -1).l).toBeCloseTo(-1.15, 2);
  });

  it('wears a kit unlike yours', () => {
    expect(pacerKit('#2980b9')).toBe(pacerKit('#95a5a6'));
    expect(pacerKit('#c0392b')).not.toBe(pacerKit('#2980b9'));
    expect(pacerKit('#f1c40f')).not.toBe(pacerKit('#2980b9'));
  });
});
