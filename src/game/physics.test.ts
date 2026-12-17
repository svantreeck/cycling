import { describe, expect, it } from 'vitest';
import { cdaFor, stepSpeed, steadySpeed, type Rider } from './physics';

const ref: Rider = { heightCm: 177.8, weightKg: 81.65 };
const kph = (ms: number) => ms * 3.6;

describe('road speed physics', () => {
  it('the reference rider has a typical road CdA and Zwift-like flat speeds', () => {
    expect(cdaFor(ref)).toBeCloseTo(0.32, 3);
    expect(kph(steadySpeed(100, ref))).toBeCloseTo(25.8, 0);
    expect(kph(steadySpeed(200, ref))).toBeCloseTo(33.8, 0);
    expect(kph(steadySpeed(300, ref))).toBeCloseTo(39.2, 0);
  });

  it('a bigger rider pushes more air and is slower at the same power; a smaller one is faster', () => {
    const big = steadySpeed(200, { heightCm: 193, weightKg: 100 });
    const small = steadySpeed(200, { heightCm: 160, weightKg: 55 });
    expect(big).toBeLessThan(steadySpeed(200, ref));
    expect(small).toBeGreaterThan(steadySpeed(200, ref));
  });

  it('speed builds towards the steady speed rather than jumping to it', () => {
    let v = 0;
    v = stepSpeed(v, 200, 1, ref);
    expect(kph(v)).toBeGreaterThan(3);
    expect(kph(v)).toBeLessThan(15);
    for (let s = 0; s < 120; s++) v = stepSpeed(v, 200, 1, ref);
    expect(v).toBeCloseTo(steadySpeed(200, ref), 1);
  });

  it('coasting slows gradually and a heavier rider coasts further', () => {
    const start = steadySpeed(200, ref);
    const light = { ...ref, weightKg: 60 };
    const heavy = { ...ref, weightKg: 110 };
    let vl = start;
    let vh = start;
    for (let s = 0; s < 10; s++) {
      vl = stepSpeed(vl, 0, 1, light);
      vh = stepSpeed(vh, 0, 1, heavy);
    }
    expect(vl).toBeLessThan(start);
    expect(vh).toBeGreaterThan(vl);
  });

  it('eventually stops when not pedalling', () => {
    let v = steadySpeed(200, ref);
    for (let s = 0; s < 600; s++) v = stepSpeed(v, 0, 1, ref);
    expect(v).toBe(0);
  });

  it('a long sample gap is integrated in small steps (no overshoot)', () => {
    expect(stepSpeed(0, 1000, 5, ref)).toBeLessThan(steadySpeed(1000, ref));
  });

  it('climbs are slow, heavier riders climb slower, and the gradient balances power', () => {
    // ~3 W/kg up 6%: around 13 km/h
    const up = kph(steadySpeed(250, ref, undefined, 6));
    expect(up).toBeGreaterThan(11);
    expect(up).toBeLessThan(16);
    const heavy = kph(steadySpeed(250, { heightCm: 177.8, weightKg: 100 }, undefined, 6));
    expect(heavy).toBeLessThan(up);
    // on a climb, weight matters more than on the flat
    const flatRatio = steadySpeed(250, { heightCm: 177.8, weightKg: 100 }) / steadySpeed(250, ref);
    expect(heavy / up).toBeLessThan(flatRatio);
  });

  it('downhill, the bike speeds up with no power until drag balances gravity', () => {
    let v = 5;
    for (let s = 0; s < 10; s++) v = stepSpeed(v, 0, 1, ref, undefined, -6);
    expect(kph(v)).toBeGreaterThan(30);
    for (let s = 0; s < 300; s++) v = stepSpeed(v, 0, 1, ref, undefined, -6);
    const terminal = kph(steadySpeed(0, ref, undefined, -6));
    expect(terminal).toBeGreaterThan(50);
    expect(terminal).toBeLessThan(75);
    expect(kph(v)).toBeCloseTo(terminal, 0);
    // stopped on a descent, you roll away
    expect(stepSpeed(0, 0, 1, ref, undefined, -6)).toBeGreaterThan(0);
    // stopped on a climb with no power, you stay put
    expect(stepSpeed(0, 0, 1, ref, undefined, 6)).toBe(0);
  });

  it('the bike slows when the road tips up at the same power', () => {
    let v = steadySpeed(200, ref);
    for (let s = 0; s < 20; s++) v = stepSpeed(v, 200, 1, ref, undefined, 8);
    expect(kph(v)).toBeLessThan(20);
  });
});
