import * as THREE from 'three/webgpu';
import { Kit } from './kit';
import { LampLight, Lamps } from './lampLight';
import { written } from './written';

/** what the shaders are told of each of those that light the rider */
type Told = Record<'spots' | 'colors', THREE.Vector4[]>;
const told = (lamps: Lamps) => lamps as unknown as Told;
const GLOW = new THREE.MeshBasicMaterial();

/** lamps by a straight road along x, both sides, so far apart */
function street(every: number, pairs = 60) {
  const k = new Kit();
  for (let i = 0; i < pairs; i++) for (const side of [-1, 1]) {
    k.add(new THREE.BoxGeometry(), '#fff', { x: i * every, y: 4, z: side * 5 });
    k.lamp(i * every, 4, side * 5, { color: side < 0 ? '#ff0000' : '#00ff00', reach: 16, pool: 10 });
  }
  const lamps = new Lamps();
  lamps.take(k.build(GLOW)!);
  return lamps;
}

/** a renderer that only counts the pictures it draws */
function counting() {
  let to: THREE.RenderTarget | null = null;
  const drawn: (THREE.RenderTarget | null)[] = [];
  const renderer = { coordinateSystem: THREE.WebGPUCoordinateSystem, getRenderTarget: () => to, setRenderTarget: (t: THREE.RenderTarget | null) => void (to = t), render: () => void drawn.push(to) } as unknown as THREE.WebGPURenderer;
  return { renderer, pictures: () => drawn.splice(0).length };
}

it('finds lamps where their shapes are put, however those are turned and sized', () => {
  const k = new Kit();
  k.push(10, 0, 0, Math.PI / 2, 0, 2);
  k.add(new THREE.BoxGeometry(), '#fff');
  k.lamp(0, 3, 1, { color: '#ffffff', reach: 5, pool: 2 });
  const mesh = k.build(GLOW)!;
  mesh.position.set(0, 100, 0);
  const lamps = new Lamps();
  lamps.take(new THREE.Group().add(mesh));
  lamps.update(new THREE.Vector3(12, 105, 0));
  const [{ at, reach, pool }] = lamps.near;
  expect(at.toArray().map((x) => Math.round(x * 1e6) / 1e6)).toEqual([12, 106, 0]);
  expect([reach, pool]).toEqual([10, 4]);
  // and the next kit starts without any
  k.add(new THREE.BoxGeometry(), '#fff');
  expect(k.build(GLOW)!.userData.lamps).toBeUndefined();
});

it('keeps the middle of its pictures on a rider who leans over', () => {
  const lamps = street(20, 10);
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.26);
  lamps.update(new THREE.Vector3(100, 5, 0));
  expect(lamps.rider.toArray()).toEqual([100, 6, 0]);
  lamps.update(new THREE.Vector3(100, 5, 0), up);
  expect(lamps.rider.distanceTo(new THREE.Vector3(100, 5, 0).add(up))).toBeLessThan(1e-6);
  expect(lamps.rider.z).toBeGreaterThan(0.2);
});

it('lights the rider from both sides, no more than one lamp could, without a jump as they ride by', () => {
  for (const every of [5, 12, 30]) {
    const lamps = street(every);
    /** how much light each lamp gives, by where it is, and how dark its shadow is, which fades toward the end of its reach */
    const now = () => new Map(told(lamps).spots.flatMap((s, i): [string, [number, number]][] => { const c = told(lamps).colors[i]; return c.w ? [[`${s.x} ${s.z}`, [c.x + c.y, s.w * (1 - (c.w / 16) ** 2) ** 2]]] : []; }));
    let [was, both, most] = [new Map<string, [number, number]>(), 0, 0];
    for (let x = 100; x < 200; x += 0.05) {
      lamps.update(new THREE.Vector3(x, 0, 0));
      const is = now();
      const all = [...is.values()].reduce((sum, [light]) => sum + light, 0);
      expect(all).toBeLessThanOrEqual(1.2001);
      if (told(lamps).colors.some((c) => c.x > 0.1) && told(lamps).colors.some((c) => c.y > 0.1)) both++;
      if (x > 100) for (const at of new Set([...was.keys(), ...is.keys()])) for (const i of [0, 1]) most = Math.max(most, Math.abs((is.get(at)?.[i] ?? 0) - (was.get(at)?.[i] ?? 0)));
      was = is;
    }
    expect(most, `${every} m apart`).toBeLessThan(0.05);
    expect(both).toBeGreaterThan(every < 30 ? 1900 : 800);
  }
});

it('draws the riders once ahead of time, and then only while a lamp is near', () => {
  const lamps = street(20, 10);
  const [rider, { renderer, pictures }] = [new THREE.Group(), counting()];
  const drawn = (x: number) => {
    lamps.update(new THREE.Vector3(x, 0, 0));
    lamps.draw(renderer, rider);
    return pictures();
  };
  expect(drawn(5000)).toBe(4);
  expect(drawn(5000)).toBe(0);
  expect(drawn(100)).toBe(2);
  // others have to be got ready for somebody else
  lamps.light(new THREE.Group());
  expect(drawn(5000)).toBe(4);
});

it('works out the light on the road once ahead of time, and then only while a lamp can be seen', () => {
  const lamps = street(20, 10);
  const light = new LampLight(lamps, new THREE.Texture());
  const { renderer, pictures } = counting();
  const drawn = (x: number) => {
    lamps.update(new THREE.Vector3(x, 0, 0));
    light.draw(renderer, new THREE.PerspectiveCamera());
    return pictures();
  };
  // the light, and that evened out
  expect([5000, 5000, 300, 300, 5000, 5000].map(drawn)).toEqual([2, 0, 2, 2, 2, 0]);
});

it('lights what the rider has on, but not what glows, and not on low graphics', async () => {
  const solid = () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
  const [lit, glow, plain, lamps] = [solid(), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()), solid(), new Lamps()];
  const rider = new THREE.Group().add(lit, glow);
  lamps.light(rider);
  // a part put on twice isn't lit twice
  const key = lit.material.customProgramCacheKey();
  lamps.light(rider);
  expect(lit.material.customProgramCacheKey()).toBe(key);
  const size = async (mesh: THREE.Mesh) => (await written(mesh.material as THREE.Material)).fragment.length;
  const usual = await size(plain);
  expect(await size(lit)).toBeGreaterThan(usual * 1.1);
  expect(glow.material.customProgramCacheKey()).toBe(new THREE.MeshBasicMaterial().customProgramCacheKey());
  lamps.live.on = false;
  const off = solid();
  lamps.light(off);
  expect(await size(off)).toBe(usual);
});
