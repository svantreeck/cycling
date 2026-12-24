import { bikeSetupFor } from './equipment';
import { BIKE_M, DRAFT_END_M, draftSaving, DROPPED_M, inDraft, joinPacer, savedWatts, stepPacer, wheelGap, wheelWatts } from './pacer';
import { steadySpeed, stepSpeed } from './physics';
import { getRoute, routeAt, ROUTE_IDS, type RouteId } from './routes';

const rider = { heightCm: 178, weightKg: 80 };
const bike = bikeSetupFor(10);
const DT = 0.5;
const PACE_W = 250;

/** what holds the wheel, given what the pacer rides at now */
type Legs = (t: number, holds: number) => number;

/** Ride with a 250 W pacer; the wheel gap at every step after the first minute. */
function follow(id: RouteId, legs: Legs, sec = 1500) {
  const route = getRoute(id);
  let you = { d: 0, mps: 0 };
  let pacer = joinPacer(0, 0);
  const ride: { t: number; gap: number; them: number; waiting: boolean }[] = [];
  for (let t = 0; t < sec; t += DT) {
    const gap = wheelGap(pacer, you.d);
    // legs are never perfectly even
    const watts = legs(t, wheelWatts(PACE_W, pacer, rider, bike)) * (1 + 0.06 * Math.sin(t / 7));
    pacer = stepPacer(pacer, PACE_W, you, DT, rider, bike, routeAt(route, pacer.d).grade);
    const mps = stepSpeed(you.mps, watts, DT, rider, inDraft(bike, draftSaving(gap)), routeAt(route, you.d).grade);
    you = { d: you.d + ((you.mps + mps) / 2) * DT, mps };
    if (t >= 60) ride.push({ t, gap: wheelGap(pacer, you.d), them: pacer.mps, waiting: !!pacer.waiting });
  }
  return ride;
}
/** From a standstill, holding what the wheel will take at speed. */
function setOff() {
  let you = { d: 0, mps: 0 };
  let pacer = joinPacer(0, 0);
  const holds = wheelWatts(PACE_W, { d: 0, mps: steadySpeed(PACE_W, rider, bike) }, rider, bike);
  const gaps: number[] = [];
  for (let t = 0; t < 90; t += DT) {
    const saving = draftSaving(wheelGap(pacer, you.d));
    pacer = stepPacer(pacer, PACE_W, you, DT, rider, bike, 0);
    const mps = stepSpeed(you.mps, 1.05 * holds, DT, rider, inDraft(bike, saving), 0);
    you = { d: you.d + ((you.mps + mps) / 2) * DT, mps };
    gaps.push(wheelGap(pacer, you.d));
  }
  return { gaps };
}
/** on the wheel, or at most side by side */
const together = ({ gap }: { gap: number }) => gap > -2.5 && gap < 6;

describe('the draft', () => {
  it('is best on the wheel, fades with distance, and is gone once you come past', () => {
    expect(draftSaving(2)).toBe(draftSaving(0));
    expect(draftSaving(6)).toBeGreaterThan(0);
    expect(draftSaving(6)).toBeLessThan(draftSaving(2));
    expect(draftSaving(DRAFT_END_M)).toBe(0);
    expect(draftSaving(-1.5)).toBe(0);
    expect(draftSaving(-10)).toBe(0);
  });
});

describe('the pacer', () => {
  it('takes you their watts less what you save, which is less the slower you climb', () => {
    const holds = (grade: number) => {
      const mps = steadySpeed(PACE_W, rider, bike, grade);
      const yours = wheelWatts(PACE_W, { d: 0, mps }, rider, bike);
      expect(yours + savedWatts(mps, 0.5, rider, bike)).toBeCloseTo(PACE_W, 6);
      // and that really is what keeps you at their speed
      expect(steadySpeed(yours, rider, inDraft(bike, draftSaving(0.5)), grade)).toBeCloseTo(mps, 3);
      return yours / PACE_W;
    };
    expect(holds(0)).toBeGreaterThan(0.85);
    expect(holds(0)).toBeLessThan(0.91);
    expect(holds(3)).toBeGreaterThan(0.95);
    expect(holds(8)).toBeGreaterThan(0.98);
  });

  it.each(ROUTE_IDS)('stays with you on %s when you hold the wheel, give or take', (id) => {
    for (const k of [1, 1.05]) {
      const ride = follow(id, (_, holds) => k * holds);
      expect(ride.filter(together).length / ride.length).toBeGreaterThan(0.8);
    }
  });

  it('pulls away when you come up short, holding their watts, then waits for you and goes again', () => {
    const ride = follow('valley', (t, holds) => (t > 300 ? holds - 30 : holds), 600);
    const from = ride.findIndex((x) => x.t > 300);
    const dropped = ride.findIndex((x) => x.waiting);
    expect(ride.slice(0, from).every((x) => x.gap < 4)).toBe(true);
    expect(ride[dropped].t).toBeGreaterThan(330);
    expect(ride[dropped].t).toBeLessThan(420);
    // no closing in between
    for (let i = from + 40; i < dropped; i++) expect(ride[i].gap).toBeGreaterThan(ride[i - 20].gap);
    const back = ride.findIndex((x, i) => i > dropped && !x.waiting);
    expect(ride[back].t - ride[dropped].t).toBeLessThan(60);
    expect(ride[back].gap).toBeLessThan(2);
  });

  it('sets off with you', () => {
    const { gaps } = setOff();
    expect(Math.max(...gaps)).toBeLessThan(5);
  });

  it.each(ROUTE_IDS)('never leaves you behind on %s, however easy you ride', (id) => {
    for (const watts of [120, 190]) expect(Math.max(...follow(id, () => watts).map((x) => x.gap))).toBeLessThan(DROPPED_M + 2);
  });

  it('lets you ride away, but not out of sight, and comes back past once you ease', () => {
    const ride = follow('valley', (t, holds) => (t > 300 && t < 360 ? 500 : holds));
    const least = Math.min(...ride.map((x) => x.gap));
    expect(least).toBeLessThan(-2 * BIKE_M);
    expect(least).toBeGreaterThan(-25);
    expect(ride.filter((x) => x.t > 700).every(together)).toBe(true);
  });

  it('gives you back the wheel after an easy minute', () => {
    const ride = follow('valley', (t, holds) => (t > 300 && t < 360 ? 80 : holds));
    expect(ride.filter((x) => x.t > 700).every(together)).toBe(true);
  });

  it('never lurches', () => {
    const ride = follow('rolling', (t) => (t % 200 < 40 ? 400 : 150));
    for (let i = 1; i < ride.length; i++) expect(Math.abs(ride[i].them - ride[i - 1].them) / DT).toBeLessThan(1.5);
  });

  it('is in the same place whether readings come often or seconds apart', () => {
    const you = { d: 0, mps: 8 };
    const from = { d: 5, mps: 8 };
    const once = stepPacer(from, 180, you, 4, rider, bike, 0);
    let often = from;
    for (let i = 0; i < 8; i++) often = stepPacer(often, 180, { d: 4 * i, mps: 8 }, 0.5, rider, bike, 0);
    expect(once.d).toBeCloseTo(often.d, 6);
  });
});
