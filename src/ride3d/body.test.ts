import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf, type Gear, type Look } from '../game/look';
import { bikeGeometry } from './bikeGeometry';
import { Spine } from './body';
import { RiderModel } from './rider';
import { disposeTree } from './riderParts';

// the cloth's pattern is drawn on a canvas, which there is none of here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const FRAMES: Gear['frame'][] = ['road', 'climb', 'aero', 'tt', 'steel', 'cobbles', 'track'];
const spineOf = (frame: Gear['frame']) => {
  const { hips, shoulder } = bikeGeometry(frame);
  return { hips, shoulder, spine: new Spine(hips, shoulder) };
};

describe.each(FRAMES)('the spine of a rider on a bike of the kind "%s"', (frame) => {
  const { hips, shoulder, spine } = spineOf(frame);

  it('runs from the hips to the shoulders', () => {
    expect(spine.at(0).distanceTo(hips)).toBeLessThan(1e-6);
    expect(spine.at(1).distanceTo(shoulder)).toBeLessThan(1e-4);
  });

  it('finds a place where it put it', () => {
    for (let t = -0.22; t < 1.05; t += 0.05)
      for (const behind of [-0.08, 0, 0.09]) {
        const { t: there, behind: off } = spine.find(spine.at(t, behind).setX(0.1));
        expect(there).toBeCloseTo(t, 4);
        expect(off).toBeCloseTo(behind, 5);
      }
  });

  it('has no kink', () => {
    const way = (t: number) => spine.at(t + 1e-3).sub(spine.at(t - 1e-3)).normalize();
    for (let t = -0.2; t < 1; t += 0.01) expect(way(t).angleTo(way(t + 0.01))).toBeLessThan(0.03);
  });
});

it('sits a rider on the saddle the same way however far down the shoulders are', () => {
  const low = FRAMES.map((frame) => {
    const { hips, spine } = spineOf(frame);
    return [-0.2, -0.1].map((t) => spine.at(t, 0.05).sub(hips).divideScalar(spine.len));
  });
  // the hips themselves are where the bend has begun
  for (const at of low) at.forEach((p, i) => expect(p.distanceTo(low[0][i])).toBeLessThan(0.02));
});

it.each(['road', 'tt'] as const)('has the jersey come further down at the back than in front, to the seat: %s', (frame) => {
  const look: Look = { ...lookOf(defaultCosmetics(), 1), design: 'checker', frame };
  const { spine } = spineOf(frame);
  const cloth: THREE.Vector3[] = [];
  const rider = new RiderModel(look, true);
  rider.group.traverse((o) => {
    const { material, geometry } = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
    if (!material?.map || !geometry) return;
    const at = geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) cloth.push(new THREE.Vector3().fromBufferAttribute(at, i));
  });
  /** the lowest that it comes, up the spine, by which side of the body it's on */
  const hem = (on: (p: THREE.Vector3, behind: number) => boolean) =>
    Math.min(...cloth.filter((p) => on(p, spine.find(p).behind)).map((p) => spine.find(p).t));
  const back = hem((p, behind) => Math.abs(p.x) < 0.03 && behind > 0.05);
  const front = hem((p, behind) => Math.abs(p.x) < 0.03 && behind < -0.05);
  const side = hem((p) => Math.abs(p.x) > 0.12);
  expect(front).toBeCloseTo(0.1, 2);
  expect(back).toBeLessThan(0.02);
  expect(back).toBeGreaterThan(-0.02);
  expect(side).toBeGreaterThan(back);
  expect(side).toBeLessThan(front + 0.01);
});

it.each(['road', 'tt'] as const)('has the top of a speed suit run on into its shorts, where a jersey lies over them: %s', (frame) => {
  /** how many corners round the back of their top stand out from the shorts by less than a millimeter */
  const flush = (design: Look['design']) => {
    const { spine } = spineOf(frame);
    const [top, shorts]: { at: THREE.Vector3; out: THREE.Vector3 }[][] = [[], []];
    new RiderModel({ ...lookOf(defaultCosmetics(), 1), design, frame }, true).group.traverse((o) => {
      const { material, geometry } = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
      if (!geometry || (!material.map && !geometry.getAttribute('joint'))) return;
      const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
      for (let i = 0; i < position.count; i++) {
        const [at, out] = [position, normal].map((a) => new THREE.Vector3().fromBufferAttribute(a, i));
        const { t, behind } = spine.find(at);
        if (Math.abs(t) < 0.12 && Math.abs(at.x) < 0.15 && behind > 0) (material.map ? top : shorts).push({ at, out });
      }
    });
    expect(top.length).toBeGreaterThan(20);
    return top.filter(({ at }) => shorts.some((s) => at.distanceTo(s.at) < 0.004 && Math.abs(at.clone().sub(s.at).dot(s.out)) < 0.001)).length;
  };
  expect(flush('checker')).toBe(0);
  // all along its hem
  expect(flush('suit')).toBeGreaterThan(20);
});

it('builds the next rider on such a bike just like the first, whatever has become of that one', () => {
  const looks = [{}, { design: 'band', sleeves: 'ranks' }, { design: 'checker' }, { design: 'suit', socks: 'rainbow' }].map((more): Look => ({ ...lookOf(defaultCosmetics(), 1), frame: 'steel', ...more }) as Look);
  const all = (rider: RiderModel) => {
    const each: Record<string, number[]>[] = [];
    rider.group.traverse((o) => {
      const g = (o as THREE.Mesh<THREE.BufferGeometry>).geometry;
      if (g) each.push(Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, [...a.array]])));
    });
    return each;
  };
  const first = looks.map((look) => {
    const rider = new RiderModel(look);
    const was = all(rider);
    rider.group.scale.setScalar(2);
    rider.group.traverse((o) => (o as THREE.Mesh<THREE.BufferGeometry>).geometry?.scale(3, 3, 3));
    disposeTree(rider.group);
    return was;
  });
  looks.forEach((look, i) => expect(all(new RiderModel(look))).toEqual(first[i]));
});
