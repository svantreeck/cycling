import { cross, Goes, Leafage, length, plus, spread, tufted, unit, type Mass, type Tuft, type V3 } from './leafage';
import { finish } from './steps';
import { bunch, IN_BLOOM, LEAFY, UPRIGHT, type Growth } from './upClose';

/** notes where the corners of a dome are in the plant: its middle, its rim, and the ring in between */
class Noted extends Leafage {
  dome: V3[] = [];
  leaves = 0;
  raised(...of: Parameters<Leafage['raised']>) {
    const put = super.raised(...of);
    const [at, n, axis, , , goes] = of;
    const aside = unit(cross(axis, n));
    const up = cross(n, aside);
    return (...corner: Parameters<typeof put>) => {
      const [x, y, z] = corner;
      if (goes === Goes.Folds) this.leaves++;
      else this.dome.push(plus(plus(plus(at, aside, x), up, y), n, z));
      return put(...corner);
    };
  }
}
/** a tuft on a round bough, `turned` a little from the way that faces there, and somewhat further in */
function on(r: number, size: number, growth: Growth, turned = 0.25) {
  const mass: Mass = { at: [0, 0.5, 0], r: [r, r, r] };
  const way = unit([0.6, 0.5, 0.62]);
  const t: Tuft = { at: plus(mass.at, way, r - 0.3 * size), n: unit(plus(way, [turned, -turned, 0])), axis: unit([0.2, 0.9, 0.1]), size, next: size, shade: 0.8, seed: 5, mass, usual: size };
  const g = new Noted();
  bunch(g, t, 2, false, growth);
  return { ...g, out: g.dome.map((p) => length(plus(p, mass.at, -1)) - r - growth.out * size) };
}

describe('a tuft up close', () => {
  it('lies on its bough, whichever way it faces, so that one goes on in the next: round for itself it would be a lump', () => {
    for (const growth of [LEAFY, IN_BLOOM]) {
      const { out } = on(0.2, 0.06, growth);
      const [mid, rim, between] = [out.slice(0, 1), out.slice(1, 13), out.slice(13)];
      expect(between.length).toBe(12);
      for (const o of [...mid, ...between]) expect(Math.abs(o) / 0.06).toBeLessThan(0.25);
      // and its rim is out of sight, under those next to it
      for (const o of rim) expect(o / 0.06).toBeLessThan(-0.4);
    }
  });

  it('goes round a bough that is no wider than itself, where it would stick out like the brim of a hat', () => {
    for (const growth of [LEAFY, UPRIGHT, IN_BLOOM]) for (const o of on(0.05, 0.07, growth).out) expect(o).toBeLessThan(0.07 * 0.25);
  });

  it('has the leaves it is to have', () => {
    const { leaves } = on(0.2, 0.06, LEAFY);
    // a stalk, a tip, and a corner to either side
    expect(leaves).toBe((6 + LEAFY.stay) * 4);
  });
});

describe('a crown up close', () => {
  const masses: Mass[] = [{ at: [0, 0.6, 0], r: [0.16, 0.12, 0.16] }, { at: [0.2, 0.55, 0.05], r: [0.14, 0.11, 0.14] }, { at: [0.08, 0.72, -0.1], r: [0.12, 0.1, 0.12] }];
  const tufts = (...filled: [boolean, boolean]) => {
    const all: Tuft[] = [];
    finish(tufted(new Leafage(), masses, 3, { of: 60, n: 60, next: 60, size: 0.74, filled, make: (_, t) => void all.push(t) }));
    return all;
  };
  /** the spots on its boughs that lie further from every tuft than that is large */
  const bare = (all: Tuft[]) => spread(masses, 60, 3).all.filter(({ p }) => all.every(({ at, size }) => length(plus(p, at, -1)) > size * 1.001));

  it('has a tuft in every gap, where you would see in between two boughs, and the rest are where they were', () => {
    const [few, all] = [tufts(false, false), tufts(true, true)];
    expect(bare(few).length).toBeGreaterThan(5);
    expect(bare(all)).toEqual([]);
    expect(all.length).toBeLessThan(few.length * 1.25);
    expect(all.slice(0, few.length)).toEqual(few);
  });

  it('loses those on the way to a shape that has none', () => {
    const [stay, go] = [tufts(true, true), tufts(true, false)];
    expect(go.map(({ at }) => at)).toEqual(stay.map(({ at }) => at));
    expect(go.slice(60).every(({ next }) => next === 0)).toBe(true);
    expect(stay.every(({ next }) => next > 0)).toBe(true);
  });
});
