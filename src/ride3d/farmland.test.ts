import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { getRoute, ROUTE_IDS } from '../game/routes';
import { CROPS, Farmland, inField, planFields, turns, type Crop, type Field } from './farmland';
import { Terrain } from './terrain';

const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

describe('fields of crops', () => {
  it('lie only where there is room for all of them', () => {
    const open = (d: number, l: number) => !(d > 2000 && d < 2600) && !(l > 30 && d > 5000) && !(l < -22);
    const fields = planFields('valley', 10_000, open);
    expect(fields.length).toBeGreaterThan(10);
    for (const f of fields) {
      for (let d = f.from; d <= f.to; d += 5) for (let l = f.near; l <= f.far; l += 5) expect(open(d, l * f.side), `${f.crop} at ${d}, ${l * f.side}`).toBe(true);
      expect(f.side).toBe(1);
    }
  });

  it('stand back from the road and from each other', () => {
    for (const id of ROUTE_IDS) {
      if (id === 'rolling') continue;
      const fields = planFields(id, 12_000, () => true);
      for (const f of fields) {
        expect(f.near).toBeGreaterThan(12);
        expect(f.far - f.near).toBeGreaterThan(14);
        expect(CROPS[id]).toContain(f.crop);
        for (const g of fields) if (g !== f && g.side === f.side) expect(g.from > f.to + 100 || g.to < f.from - 100).toBe(true);
      }
    }
  });

  it('knows what is in one', () => {
    const f: Field = { crop: 'corn', side: -1, from: 100, to: 160, near: 15, far: 40, seed: 1 };
    expect(inField([f], 130, -20)).toBe(true);
    expect(inField([f], 130, 20)).toBe(false);
    expect(inField([f], 165, -20)).toBe(false);
    expect(inField([f], 165, -20, 6)).toBe(true);
  });

  it('come up all over the field at once, a few at a time', () => {
    for (const n of [1, 2, 7, 100, 987, 3100]) {
      const turn = turns(n);
      const all = Array.from({ length: n }, (_, i) => turn(i));
      expect(new Set(all).size).toBe(n);
      expect(Math.max(...all)).toBe(n - 1);
      // by the time a tenth of them have, no long stretch of a row is without any
      let bare = 0;
      if (n > 90) for (const t of all) expect((bare = t < n / 10 ? 0 : bare + 1), `${n}`).toBeLessThan(26);
    }
  });

  it('are drawn with fewer plants the further off they are, and all of them up close', () => {
    const route = getRoute('valley');
    const land = new Farmland({ route, fields: [{ crop: 'poppies', side: 1, from: 1000, to: 1060, near: 14.5, far: 40, seed: 3 }], low: false, ground: () => 0 });
    for (const _ of land.build());
    const [, plants] = land.group.children as THREE.InstancedMesh[];
    const { x, z } = plants.boundingSphere!.center;
    const all = plants.count;
    const seen = (away: number) => (land.see(x + away, z), plants.visible ? plants.count : 0);
    expect(all).toBeGreaterThan(1000);
    expect([0, 60, 140].map(seen)).toEqual([all, all, all]);
    const way = Array.from({ length: 30 }, (_, i) => seen(140 + i * 5));
    for (let i = 1; i < way.length; i++) expect(way[i]).toBeLessThanOrEqual(way[i - 1]);
    // never many more at once
    for (let i = 1; i < way.length; i++) expect(way[i - 1] - way[i]).toBeLessThan(all * 0.12);
    expect(way.at(-1)).toBe(0);
  });

  it('has where its plants stand let go of when you are far away, once, and worked out the same when you come back', () => {
    const land = new Farmland({ route: getRoute('valley'), fields: [{ crop: 'pumpkins', side: 1, from: 1000, to: 1060, near: 14.5, far: 40, seed: 3 }], low: false, ground: () => 0 });
    for (const _ of land.build());
    const [, plants] = land.group.children as THREE.InstancedMesh[];
    const { x, z } = plants.boundingSphere!.center;
    const all = [plants.instanceMatrix, plants.instanceColor!];
    const gone = vi.fn();
    for (const a of all) a.addEventListener('dispose', gone);
    const was = all.map((a) => [...a.array]);
    // never drawn yet
    land.see(x + 900, z);
    expect(gone).not.toHaveBeenCalled();
    land.see(x, z);
    for (const a of all) a.onUploadCallback();
    // they don't show from there, but you may turn round
    land.see(x + 330, z);
    expect(gone).not.toHaveBeenCalled();
    for (const away of [900, 901]) land.see(x + away, z);
    expect(gone).toHaveBeenCalledTimes(2);
    expect(all.map((a) => [...a.array])).toEqual(was);
  });

  it.each(ROUTE_IDS)('grows every crop of %s on the ground, clear of the road', (id) => {
    const route = getRoute(id);
    const terrain = new Terrain(route);
    const ground = (x: number, z: number) => terrain.heightAt(x, z);
    // past the town by the lake, whose quay is no place for one
    const fields = [...new Set(CROPS[id])].map((crop: Crop, i): Field => ({ crop, side: i % 2 ? 1 : -1, from: 1000 + i * 90, to: 1050 + i * 90, near: 14.5, far: 32, seed: i }));
    for (const low of [false, true]) {
      const land = new Farmland({ route, fields, low, ground });
      for (const _ of land.build());
      const p = new THREE.Vector3();
      const m = new THREE.Matrix4();
      let n = 0;
      land.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const at = mesh.geometry?.getAttribute('position');
        if (!at) return;
        n++;
        const copies = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
        for (let k = 0; k < copies; k += 13)
          for (let i = 0; i < at.count; i += 17) {
            p.fromBufferAttribute(at, i);
            if (mesh instanceof THREE.InstancedMesh) {
              mesh.getMatrixAt(k, m);
              p.applyMatrix4(m);
            }
            const over = p.y - ground(p.x, p.z);
            expect(over).toBeGreaterThan(-0.6);
            expect(over).toBeLessThan(4);
            expect(terrain.nearest(p.x, p.z).dist).toBeGreaterThan(11);
          }
      });
      // on Low there are only the rows
      expect(n).toBeGreaterThanOrEqual(fields.length * (low ? 1 : 2));
    }
  });
});
