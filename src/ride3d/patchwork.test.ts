import { describe, expect, it } from 'vitest';
import { getRoute, routeAt } from '../game/routes';
import { largest, planPatchwork, PLANTS_WITHIN_M, Plots, type PatchworkOpts, type Plot } from './patchwork';

const LENGTH = 12_000;
/** level all over, unless told otherwise */
const plan = (o: Partial<PatchworkOpts> = {}) => planPatchwork({ lengthM: LENGTH, room: () => true, high: (_, l) => Math.abs(l) * 0.1, low: () => false, ...o });
const name = (p: Plot) => `${p.crop} at ${Math.round(p.from)}–${Math.round(p.to)}, ${p.side * Math.round(p.near)}–${p.side * Math.round(p.far)}`;
const isStrip = (p: Plot, all: Plot[]) => all.some((o) => o !== p && o.side === p.side && o.from === p.from && o.to === p.to && (o.near === p.far || o.far === p.near));

it('finds the largest block with nothing in the way', () => {
  const rows = (...of: string[]) => of.map((r) => [...r].map((c) => c === '.'));
  expect(largest(rows('...', '...'))).toEqual({ i0: 0, i1: 3, j0: 0, j1: 2, area: 6 });
  expect(largest(rows('..x..', '..x..', '.....', 'xx...'))).toEqual({ i0: 3, i1: 5, j0: 0, j1: 4, area: 8 });
  expect(largest(rows('xx', 'xx')).area).toBe(0);
});

describe("Hollowbrook's plots", () => {
  it('have room for all of them, and grass between one and the next', () => {
    const room = (d: number, l: number) => !(d > 3000 && d < 3400 && l > 0 && l < 90) && !(l < -60 && d > 7000 && d < 9000);
    const plots = plan({ room });
    expect(plots.length).toBeGreaterThan(150);
    for (const p of plots) {
      for (let d = p.from + 5; d < p.to; d += 10) for (let l = p.near + 5; l < p.far; l += 10) expect(room(d, l * p.side), name(p)).toBe(true);
      expect(p.near, name(p)).toBeGreaterThan(14);
      expect(p.from, name(p)).toBeGreaterThan(0);
      expect(p.to, name(p)).toBeLessThan(LENGTH);
      for (const o of plots) {
        if (o === p || o.side !== p.side) continue;
        const [along, off] = [Math.max(p.from, o.from) - Math.min(p.to, o.to), Math.max(p.near, o.near) - Math.min(p.far, o.far)];
        // strips lie side by side
        expect(Math.max(along, off), `${name(p)} and ${name(o)}`).toBeGreaterThanOrEqual(o.from === p.from && o.to === p.to ? 0 : 6.9);
      }
    }
  });

  it('differ from the ones beside them', () => {
    const plots = plan();
    for (const p of plots) for (const o of plots) {
      if (o === p || o.side !== p.side) continue;
      const touch = Math.max(p.near, o.near) - Math.min(p.far, o.far) < 8 && o.from === p.from && o.to === p.to;
      if (touch && o.near >= p.far) expect(o.crop, `${name(p)} and ${name(o)}`).not.toBe(p.crop);
    }
    // by the road one after the other, too
    for (const side of [1, -1]) {
      const by = plots.filter((p) => p.side === side && p.near < 20).sort((a, b) => a.from - b.from);
      by.forEach((p, i) => i && p.from - by[i - 1].to < 10 && expect(p.crop, name(p)).not.toBe(by[i - 1].crop));
    }
  });

  it('are partly in strips, two crops by turns along the slope', () => {
    const plots = plan();
    const strips = plots.filter((p) => isStrip(p, plots));
    expect(strips.length / plots.length).toBeGreaterThan(0.2);
    expect(strips.length / plots.length).toBeLessThan(0.65);
    for (const p of strips) {
      expect(p.along, name(p)).toBe(true);
      const [next, over] = [p.far, p.far * 2 - p.near].map((near) => strips.find((o) => o.side === p.side && o.from === p.from && Math.abs(o.near - near) < 0.01));
      if (next) expect(next.crop).not.toBe(p.crop);
      if (next && over) expect(over.crop).toBe(p.crop);
    }
  });

  it('have no bare earth by the road, nor tall corn before what is to be seen, and rows that run away from it near by', () => {
    const plots = plan({ low: (side, _, to) => side > 0 && to < 6000 });
    const by = plots.filter((p) => p.near < 20);
    expect(by.length).toBeGreaterThan(40);
    expect(by.filter((p) => p.crop === 'plowed')).toEqual([]);
    expect(by.filter((p) => p.crop === 'maize' && p.side > 0 && p.to < 6000)).toEqual([]);
    expect(by.some((p) => p.crop === 'maize' && p.side < 0)).toBe(true);
    for (const p of plots) if (p.near < PLANTS_WITHIN_M && !isStrip(p, plots)) expect(p.along, name(p)).toBe(false);
  });

  it('are only where you see them from the road', () => {
    // a ridge along the right of it, with low ground behind
    const plots = plan({ high: (_, l) => (l > 0 ? (l < 90 ? l * 0.2 : -10) : -l * 0.1) });
    expect(plots.filter((p) => p.side > 0 && p.near > 110).map(name)).toEqual([]);
    expect(plots.filter((p) => p.side < 0 && p.near > 110).length).toBeGreaterThan(30);
  });

  it('know what is in one of them, or near it', () => {
    const route = getRoute('rolling');
    const p: Plot = { crop: 'maize', side: -1, from: 1000, to: 1180, near: 14.5, far: 90, along: false, seed: 1 };
    const plots = new Plots(route, [p]);
    const at = (d: number, l: number, margin?: number) => {
      const q = routeAt(route, d);
      return plots.has(q.x - q.dz * l, q.z + q.dx * l, margin);
    };
    for (const d of [1003, 1050, 1111, 1177]) {
      for (const l of [-16, -50, -88]) expect(at(d, l), `${d}, ${l}`).toBe(true);
      for (const l of [-13, 16, 50, -92]) expect(at(d, l), `${d}, ${l}`).toBe(false);
      for (const l of [-11, -93]) expect(at(d, l, 5), `${d}, ${l}`).toBe(true);
    }
    expect([at(995, -50), at(995, -50, 7), at(1190, -50), at(1190, -50, 12)]).toEqual([false, true, false, true]);
  });
});
