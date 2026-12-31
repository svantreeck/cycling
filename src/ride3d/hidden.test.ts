import * as THREE from 'three/webgpu';
import { Foresight, Glance, kept } from './hidden';

const [W, H] = [64, 32];
/** looking along -z from the middle of the world */
const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 10_000);
camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
camera.updateProjectionMatrix();
const viewOf = (c: THREE.PerspectiveCamera) => {
  c.updateMatrixWorld();
  return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
};
/** `far` and `water` for each square, from the top left */
const glance = (far: (x: number, y: number) => number, water: (x: number, y: number) => boolean = () => false) => {
  const all = Array.from({ length: W * H }, (_, i) => [i % W, Math.floor(i / W)] as const);
  return new Glance(Uint16Array.from(all.flatMap(([x, y]) => [Math.ceil(kept(far(x, y))), +water(x, y)])), W, H, viewOf(camera));
};
const box = (x: number, y: number, z: number, side = 4) => new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(side, side, side));

it('hides what lies wholly behind something, and nothing else', () => {
  const wall = glance(() => 50);
  expect(wall.hides(box(0, 0, -200))).toBe(true);
  expect(wall.hides(box(0, 0, -30))).toBe(false);
  // it sticks out in front
  expect(wall.hides(box(0, 0, -51))).toBe(false);
  // the camera is in it
  expect(wall.hides(box(0, 0, 0, 1000))).toBe(false);
});

it('shows what can be seen past an edge or through a gap, up or down and to either side', () => {
  const left = glance((x) => (x < W / 2 ? 50 : 1000));
  expect(left.hides(box(-60, 0, -200))).toBe(true);
  expect(left.hides(box(60, 0, -200))).toBe(false);
  // it's nearly at the edge, and by the time this is known you've moved on
  expect(left.hides(box(-6, 0, -200))).toBe(false);
  const low = glance((_, y) => (y >= H / 2 ? 50 : 1000));
  expect(low.hides(box(0, -20, -200))).toBe(true);
  expect(low.hides(box(0, 20, -200))).toBe(false);
});

it('tells far-off things quickly, and never hides what a closer look would show', () => {
  // hills of all heights, with gaps
  const hills = glance((x, y) => (y > H / 2 - 4 - 3 * Math.sin(x / 5) ? 300 + 40 * (x % 7) : 5000));
  let [both, only] = [0, 0];
  for (let i = 0; i < 4000; i++) {
    const u = (k: number) => ((i * k) % 997) / 997;
    const [x, y, z, half] = [(u(131) - 0.5) * 1600, (u(457) - 0.5) * 300, -250 - u(613) * 1500, 5 + u(271) * 20];
    for (const mirrored of [false, true]) {
      const slow = hills.hides(box(x, y, z, half * 2), mirrored);
      const quick = hills.hidesFar({ x, y, z, hx: half, hy: half, hz: half }, mirrored);
      if (quick) expect(slow).toBe(true);
      if (slow) quick ? both++ : only++;
    }
  }
  expect(both).toBeGreaterThan(500);
  expect(only).toBeLessThan(both * 0.15);
});

it('hides in the water only what it can say something about', () => {
  const wall = glance(() => 50);
  expect(wall.hides(box(0, 0, -200), true)).toBe(true);
  // you don't see this high, but the water may show it
  expect(wall.hides(box(0, 150, -200))).toBe(true);
  expect(wall.hides(box(0, 150, -200), true)).toBe(false);
});

it('says where water shows, wherever another camera has it by now', () => {
  expect(glance(() => 50).waterIn(viewOf(camera))).toBeNull();
  const pond = glance(() => 50, (x, y) => x >= 40 && x < 44 && y >= 20 && y < 22);
  const at = pond.waterIn(viewOf(camera))!;
  expect(at.min.x).toBeLessThan((40 / W) * 2 - 1);
  expect(at.max.x).toBeGreaterThan((44 / W) * 2 - 1);
  expect(at.max.x).toBeLessThan(0.6);
  expect(at.min.y).toBeLessThan(1 - (22 / H) * 2);
  expect(at.max.y).toBeGreaterThan(1 - (20 / H) * 2);
  // turned to the right, it lies further to the left
  const turned = camera.clone();
  turned.coordinateSystem = camera.coordinateSystem;
  turned.updateProjectionMatrix();
  turned.rotation.y = -0.1;
  expect(pond.waterIn(viewOf(turned))!.max.x).toBeLessThan(at.max.x - 0.05);
});

describe('where you will be', () => {
  const riding = (at: (frame: number) => [x: number, z: number, turn: number]) => {
    const f = new Foresight();
    const c = new THREE.PerspectiveCamera();
    const put = (frame: number) => {
      const [x, z, turn] = at(frame);
      c.position.set(x, 1.5, z);
      c.rotation.y = turn;
      c.updateMatrixWorld();
      return c.matrixWorld;
    };
    for (let i = 0; i < 5; i++) {
      put(i);
      f.see(c);
    }
    return { f, put };
  };

  it('is straight on, or round the bend, as you go', () => {
    // 90 km/h on a phone drawing 45 a second, along a road and round a bend
    for (const at of [(i: number) => [0, -i * 0.55, 0] as [number, number, number], (i: number) => [Math.cos(i / 90) * 50, -Math.sin(i / 90) * 50, i / 90] as [number, number, number]]) {
      const { f, put } = riding(at);
      const seen = f.after(9);
      const then = put(4 + 9);
      expect(new THREE.Vector3().setFromMatrixPosition(seen).distanceTo(new THREE.Vector3().setFromMatrixPosition(then))).toBeLessThan(0.6);
      expect(new THREE.Vector3(0, 0, -1).transformDirection(seen).dot(new THREE.Vector3(0, 0, -1).transformDirection(then))).toBeGreaterThan(0.9999);
    }
  });

  it('is where you are, standing still or put somewhere else', () => {
    const still = riding(() => [3, 4, 1]);
    expect(still.f.after(9).elements).toEqual(still.put(0).elements.map((x) => expect.closeTo(x, 6)));
    const jumped = riding((i) => [i < 4 ? i : 500, 0, 0]);
    expect(jumped.f.after(9).elements[12]).toBe(500);
  });
});
