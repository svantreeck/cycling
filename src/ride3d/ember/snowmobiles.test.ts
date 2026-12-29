import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { getRoute } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { SCALE } from '../landmarks';
import { nearestAlong } from '../pathPlan';
import { Terrain } from '../terrain';
import type { Weebles } from '../weeble';
import { Laps, trailRound, type Trail } from './snowmobiles';

const S = SCALE.snowmobiles;
/** the trail as if the shop stood at 0, 0 on flat ground */
const flat = trailRound((x, z) => ({ x: x * S, z: z * S }), () => 0);
const round = (t: Trail, step = 0.5) => Array.from({ length: Math.floor(t.long / step) }, (_, i) => i * step);

describe('the snowmobile trail', () => {
  it('ends where it begins, going the same way', () => {
    const [a, b] = [flat.at(0), flat.at(flat.long - 1e-6)];
    for (const k of ['x', 'y', 'z', 'dx', 'dz'] as const) expect(a[k], k).toBeCloseTo(b[k], 2);
    for (const s of round(flat)) {
      const [p, q] = [flat.at(s), flat.at(s + 0.5)];
      expect(Math.hypot(q.x - p.x, q.z - p.z), `${s} m`).toBeCloseTo(0.5, 1);
      expect(p.dx * q.dx + p.dz * q.dz, `${s} m`).toBeGreaterThan(0.97);
    }
  });

  it('has one jump, up to its lip and down to the ground again', () => {
    const ups = round(flat, 0.1).map((s) => ({ s, y: flat.at(s).y }));
    const top = ups.reduce((a, b) => (b.y > a.y ? b : a));
    expect(top.y).toBeGreaterThan(0.85);
    expect(top.s).toBeGreaterThan(flat.lip - 0.4);
    expect(top.s).toBeLessThan(flat.lip + 3.6);
    expect(ups.filter((u) => u.y > 0.01).length / 10).toBeLessThan(13);
  });

  it('keeps to its own ground, and well off the road', () => {
    const route = getRoute('emberwood');
    const p = planLandmarks(route, new Terrain(route)).find((l) => l.kind === 'snowmobiles')!;
    const [c, s] = [Math.cos(p.rot), Math.sin(p.rot)];
    const trail = trailRound((x, z) => ({ x: p.x + (x * c + z * s) * S, z: p.z + (z * c - x * s) * S }), () => 0);
    for (const at of round(trail, 2)) {
      const { x, z } = trail.at(at);
      // with the heap beside it
      expect(Math.hypot(x - p.x, z - p.z) + 3.4, `${at} m`).toBeLessThan(p.r);
      // beyond the bank by the road (snow.ts), which ends 10.4 m from its middle
      expect(Math.abs(nearestAlong(route, x, z, 10_050).l) - 3.4, `${at} m`).toBeGreaterThan(14);
    }
  });
});

describe('those out for a spin', () => {
  const mat = new THREE.MeshBasicMaterial();
  const laps = new Laps(flat, S, { solid: mat, glow: mat }, false);
  const [sleds, riders] = [laps.group.children.slice(0, 3), laps.group.children[3].userData.weebles as Weebles];
  const snow = laps.group.children[4] as THREE.InstancedMesh;
  /** half a minute, 20 pictures a second */
  const frames = Array.from({ length: 600 }, (_, i) => {
    laps.update(i / 20, 0, 0);
    return sleds.map((s, k) => {
      const on = round(flat, 0.25).reduce((best, a) => ((p, q) => (Math.hypot(p.x - s.position.x, p.z - s.position.z) < Math.hypot(q.x - s.position.x, q.z - s.position.z) ? a : best))(flat.at(a), flat.at(best)), 0);
      return { s: on, up: s.position.y - flat.at(on).y, at: s.position.clone(), rider: riders.feet(k).clone() };
    });
  });

  it('never sink into the snow, and are in the air only after the lip', () => {
    for (const f of frames) for (const { s, up } of f) {
      expect(up, `${s} m`).toBeGreaterThan(-0.12);
      const after = (s - flat.lip + flat.long) % flat.long;
      if (after > 9.2 && after < flat.long - 0.5) expect(up, `${s} m`).toBeLessThan(0.15);
    }
    // each of them jumps, half a meter over the snow or more
    for (const k of [0, 1, 2]) expect(Math.max(...frames.map((f) => f[k].up))).toBeGreaterThan(0.5);
  });

  it('keep apart, and go on without a leap', () => {
    frames.forEach((f, i) => {
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) expect(f[a].at.distanceTo(f[b].at), `${i / 20} s`).toBeGreaterThan(9);
      if (i) f.forEach((m, k) => expect(m.at.distanceTo(frames[i - 1][k].at), `${i / 20} s`).toBeLessThan(0.65));
    });
  });

  it('have someone in the saddle', () => {
    for (const f of frames) for (const { at, rider } of f) {
      expect(rider.y - at.y).toBeGreaterThan(0.4);
      expect(rider.distanceTo(at)).toBeLessThan(1.6);
    }
  });

  it('throw up snow behind them, but none in the air', () => {
    const m = new THREE.Matrix4();
    const size = (i: number) => (snow.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixColumn(m, 0).length());
    for (let t = 0; t < 12; t += 0.05) {
      laps.update(t, 0, 0);
      sleds.forEach((s, k) => {
        const lumps = Array.from({ length: snow.count / 3 }, (_, j) => size(k * (snow.count / 3) + j));
        for (const l of lumps) expect(l).toBeLessThan(0.5);
        // long enough up there for the last of it to be down
        const high = s.position.y - flat.at(0).y;
        if (high < 0.05) expect(Math.max(...lumps)).toBeGreaterThan(0.1);
      });
    }
  });

  it('stop when nobody is near', () => {
    laps.update(5, 0, 0);
    const before = sleds.map((s) => s.position.clone());
    laps.update(6, 400, 0);
    expect(laps.group.visible).toBe(true);
    expect(sleds.map((s) => s.position.distanceTo(before.shift()!))).toEqual([0, 0, 0]);
    laps.update(6, 700, 0);
    expect(laps.group.visible).toBe(false);
  });
});
