import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { defaultCosmetics, lookOf } from '../game/look';
import { MOST_LEAN } from './lean';
import { RiderModel } from './rider';
import { loft, placeLimb, v } from './riderParts';

/** the volume inside a closed shape: negative if its faces point inwards (they'd be invisible) */
function volume(g: THREE.BufferGeometry) {
  const p = g.toNonIndexed().getAttribute('position');
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    sum += a.dot(b.cross(c)) / 6;
  }
  return sum;
}

describe('rider parts', () => {
  it('lofts face outwards whichever way their rings run', () => {
    const rings = [0, 0.5, 1].map((y) => ({ c: v(0, y, 0), a: v(0.2, 0, 0), b: v(0, 0, 0.2) }));
    const full = Math.PI * 0.2 * 0.2;
    for (const r of [rings, [...rings].reverse()]) expect(volume(loft(r, { seg: 24 }))).toBeGreaterThan(full * 0.95);
  });

  it('keeps a calf at the back as the shin swings through upright', () => {
    const o = new THREE.Object3D();
    for (let lean = -0.4; lean <= 0.4; lean += 0.05) {
      placeLimb(o, v(0.1, 1, 0), v(0.11, 0.6, lean));
      expect(v(0, 0, 1).applyQuaternion(o.quaternion).z).toBeLessThan(-0.6);
    }
  });
});

describe('rider', () => {
  it('reaches the pedals all the way round without stretching a leg', () => {
    for (const frame of ['road', 'climb', 'aero', 'tt', 'steel', 'cobbles', 'track'] as const) {
      const rider = new RiderModel({ ...lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 12), frame });
      const limbs = (rider as unknown as { legs: { thigh: THREE.Object3D; shin: THREE.Object3D }[] }).legs;
      for (let i = 0; i < 40; i++) {
        rider.update(1 / 40, 60, 8);
        for (const { thigh, shin } of limbs) {
          expect(thigh.scale.y).toBeCloseTo(0.425, 2);
          expect(shin.scale.y).toBeCloseTo(0.405, 2);
        }
      }
    }
  });

  /** the lowest there is of a rider and bike, behind the pedals and in front of them (m) */
  const lowest = (rider: RiderModel) => {
    const low = [Infinity, Infinity];
    const p = v(0, 0, 0);
    rider.group.updateMatrixWorld(true);
    rider.group.traverse((o) => {
      const at = (o as THREE.Mesh).geometry?.getAttribute('position');
      for (let i = 0; i < (at?.count ?? 0); i++) {
        p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        low[p.z > 0 ? 1 : 0] = Math.min(low[p.z > 0 ? 1 : 0], p.y);
      }
    });
    return low;
  };

  it('stands on the road on both its tires', () => {
    for (const frame of ['road', 'climb', 'aero', 'tt', 'steel', 'cobbles', 'track'] as const) {
      const rider = new RiderModel({ ...lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 12), frame });
      for (const y of lowest(rider)) expect(Math.abs(y)).toBeLessThan(0.002);
    }
  });

  it('leans over on its tires, to the right or the left, with its eyes more level than the bike', () => {
    const rider = new RiderModel(lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 12));
    const head = (rider as unknown as { head: THREE.Group }).head;
    for (const lean of [MOST_LEAN, -MOST_LEAN]) {
      // riding along z, x is to the left
      rider.face({ x: 0, y: 0, z: 3 }, lean);
      for (const y of lowest(rider)) expect(Math.abs(y)).toBeLessThan(0.002);
      const at = head.localToWorld(v(0, 0, 0));
      expect(at.x * Math.sign(lean)).toBeLessThan(-0.3);
      const tilt = Math.asin(head.localToWorld(v(1, 0, 0)).sub(at).y);
      expect(Math.abs(tilt)).toBeLessThan(Math.abs(lean) * 0.5);
    }
  });

  it('hangs its head forward from the neck when it nods', () => {
    const rider = new RiderModel(lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 12));
    const head = (rider as unknown as { head: THREE.Group }).head;
    const crown = () => (rider.group.updateMatrixWorld(true), head.localToWorld(v(0, 0.2, 0)));
    const neck = () => (rider.group.updateMatrixWorld(true), head.getWorldPosition(v(0, 0, 0)));
    const [up, neckUp] = [crown(), neck()];
    rider.nod(0.4);
    expect(crown().z).toBeGreaterThan(up.z + 0.05);
    expect(crown().y).toBeLessThan(up.y);
    expect(neck().distanceTo(neckUp)).toBeCloseTo(0, 6);
  });
});
