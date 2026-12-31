import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf, type Look } from '../game/look';
import { openCard } from './card';
import { Jointed } from './joints';
import { pretend } from './pretend';
import { makeRenderer, start } from './renderer';
import { RiderModel } from './rider';
import { RiderPictures } from './riderShadow';
import { Sun } from './sunShadow';

const look = (more: Partial<Look> = {}): Look => ({ ...lookOf({ ...defaultCosmetics(), kitColor: '#c0392b' }, 1), ...more });
const meshes = (rider: RiderModel) => {
  const all: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[] = [];
  rider.group.updateMatrixWorld(true);
  rider.group.traverse((o) => void ((o as THREE.Mesh).isMesh && all.push(o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>)));
  return all;
};
/** where each corner of a mesh is */
function* corners(mesh: THREE.Mesh) {
  const { count } = mesh.geometry.getAttribute('position');
  for (let i = 0; i < count; i++) yield mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
}
const ride = (rider: RiderModel) => {
  rider.update(1.3, 80, 8);
  rider.face({ x: 1, y: 0.1, z: 4 }, 0.3);
  rider.nod(0.2);
};

it.each(['road', 'cobbles', 'climb', 'tt'] as const)('is in two pieces, what shines and what does not, whose every corner goes where the part it is on goes: %s', (frame) => {
  const [apart, whole] = [0, 1].map(() => new RiderModel(look({ frame }), true));
  whole.fuse();
  [apart, whole].forEach(ride);
  const pieces = meshes(whole);
  expect(pieces).toHaveLength(2);
  expect(pieces.every((o) => o instanceof Jointed)).toBe(true);
  const [shining, dull] = pieces.sort((a, b) => b.material.emissive.r - a.material.emissive.r).map((o) => [...corners(o)]);
  const from = { shining: 0, dull: 0 };
  let same = 0;
  for (const o of meshes(apart)) {
    const which = o.material.emissive.getHex() ? 'shining' : 'dull';
    const { count } = o.geometry.getAttribute('position');
    const start = from[which];
    from[which] += count;
    // where a skin on two parts is, only the whole knows
    if (o.geometry.hasAttribute('joint')) continue;
    let i = start;
    for (const p of corners(o)) expect((which === 'shining' ? shining : dull)[i++].distanceTo(p)).toBeLessThan(1e-4);
    same += count;
  }
  expect([from.shining, from.dull]).toEqual([shining.length, dull.length]);
  expect(same).toBeGreaterThan(0.7 * (shining.length + dull.length));
});

it('leaves out what a sky shows in, which one plain shape would hide', () => {
  const shining = (more: Partial<Look>) => meshes(new RiderModel(look(more))).filter((o) => o.material.envMap && !(o instanceof Jointed)).length;
  expect(shining({ paint: 'racing' })).toBe(0);
  for (const paint of ['metallic', 'pearl', 'chrome', 'oil'] as const) expect(shining({ paint })).toBe(1);
  expect(shining({ paint: 'racing', glasses: 'mirror' })).toBe(1);
  expect(shining({ paint: 'racing', head: 'visor' })).toBe(1);
  expect(shining({ paint: 'racing', wheels: 'oil' })).toBe(2);
});

it('leaves nothing for three.js to look through but what it draws', () => {
  const empty: THREE.Object3D[] = [];
  new RiderModel(look()).group.traverse((o) => void (!o.children.length && !(o as THREE.Mesh).isMesh && empty.push(o)));
  expect(empty).toEqual([]);
});

it('keeps the skin of a leg in one piece all the way round, bent at the hip and the knee', () => {
  const rider = new RiderModel(look());
  const [skin] = meshes(rider).sort((a, b) => b.geometry.getAttribute('position').count - a.geometry.getAttribute('position').count);
  const { joint, position } = skin.geometry.attributes;
  const index = skin.geometry.index!;
  // the triangles that are on two parts: how long their sides are where they were built, and as they're drawn
  const shared = Array.from({ length: index.count / 3 }, (_, t) => [0, 1, 2].map((k) => index.getX(3 * t + k))).filter((t) => t.some((i) => joint.getZ(i) > 0 && joint.getZ(i) < 1));
  expect(shared.length).toBeGreaterThan(1000);
  const sides = (at: (i: number) => THREE.Vector3) => shared.map((t) => t.map((i, k) => at(i).distanceTo(at(t[(k + 1) % 3]))));
  const built = sides((i) => new THREE.Vector3().fromBufferAttribute(position, i));
  for (let turn = 0; turn < 12; turn++) {
    rider.update(1 / 12, 60, 8);
    const now = sides((i) => skin.getVertexPosition(i, new THREE.Vector3()));
    const most = Math.max(...now.map((s, i) => Math.max(...s.map((m, k) => m - built[i][k]))));
    expect(most).toBeLessThan(0.05);
  }
});

it('leaves the rider off the bike when only that is wanted', () => {
  const rider = new RiderModel(look());
  const top = () => Math.max(...meshes(rider).flatMap((o) => [...corners(o)]).map((p) => p.y));
  expect(top()).toBeGreaterThan(1.6);
  rider.dismount();
  const bike = top();
  expect(bike).toBeGreaterThan(0.9);
  expect(bike).toBeLessThan(1.2);
  // and it stays off
  ride(rider);
  expect(top()).toBeLessThan(1.25);
});

it('pedals in every picture and shadow, also of a rider who stays where they are', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    renderer.shadowMap.enabled = true;
    await start(renderer);
    /** where the parts are, each time that's sent */
    const sent: string[] = [];
    (await openCard()).device.queue.writeBuffer = (_to, _at, what) => {
      const { length } = what as Float32Array;
      if (length === 16 * 16) sent.push(Array.from(what as Float32Array).join());
    };
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 30);
    camera.position.z = 5;
    const sun = Object.assign(new Sun('#fff', 2), { castShadow: true });
    const rider = new RiderModel(look());
    rider.group.traverse((o) => (o.castShadow = true));
    const scene = new THREE.Scene().add(rider.group, sun, Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshLambertMaterial()), { receiveShadow: true }));
    const own = new RiderPictures(1, 64);
    const draw = () => {
      renderer.updateFrame();
      own.take(renderer, rider.group, camera, 0);
      renderer.render(scene.add(rider.group), camera);
      return sent.splice(0);
    };
    const had = new Set<string>();
    for (let i = 0; i < 4; i++) {
      rider.update(0.1, 60, 0);
      const now = draw();
      // what shines and what doesn't: in the picture, in two of the sun's shadows and in their own
      expect(now).toHaveLength(8);
      expect(new Set(now).size).toBe(1);
      expect(had.has(now[0])).toBe(false);
      had.add(now[0]);
    }
  }));
