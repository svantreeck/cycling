import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { getRoute, ROUTE_IDS } from '../game/routes';
import { CROPS, Farmland, inField, planFields, type Crop, type Field } from './farmland';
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
      const fields = planFields(id, 12_000, () => true);
      for (const f of fields) {
        expect(f.near).toBeGreaterThan(12);
        expect(f.far - f.near).toBeGreaterThan(14);
        expect(CROPS[id]).toContain(f.crop);
        for (const g of fields) if (g !== f && g.side === f.side) expect(g.from > f.to + 100 || g.to < f.from - 100).toBe(true);
      }
    }
  });

  it('are fewer on the bare downs than in the valley', () => {
    const [valley, downs] = (['valley', 'rolling'] as const).map((id) => planFields(id, 12_000, () => true).length);
    expect(downs).toBeLessThan(valley * 0.6);
  });

  it('knows what is in one', () => {
    const f: Field = { crop: 'corn', side: -1, from: 100, to: 160, near: 15, far: 40, seed: 1 };
    expect(inField([f], 130, -20)).toBe(true);
    expect(inField([f], 130, 20)).toBe(false);
    expect(inField([f], 165, -20)).toBe(false);
    expect(inField([f], 165, -20, 6)).toBe(true);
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
