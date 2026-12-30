import * as THREE from 'three/webgpu';
import { Flames, LOG_FIRE } from './fire';
import { Kit } from './kit';
import { CHIMNEY, ENGINE, Smoke, STEAM } from './smoke';
import { EACH, Swarm } from './swarm';
import { shared } from './tsl';

const GREY = new THREE.MeshBasicMaterial();
const SUN = new THREE.Vector3(0.3, 0.8, 0.5);
const from = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** things in a row along x, each `n` squares, which only say which of them it is */
function row(xs: number[], { most = 100, own = [] as number[][], n = 2 } = {}) {
  const swarm = new Swarm<{ at: THREE.Vector3 }>(GREY, { name: 'things', scaled: (t) => ({ ...t }), squares: ({ at }) => Array.from({ length: n }, () => Array<number>(EACH).fill(at.x)), count: () => n, most, seenM: 500, own });
  const o = new THREE.Object3D();
  o.userData.things = xs.map((x) => ({ at: from(x) }));
  swarm.take(o);
  /** the first number of each square that's drawn */
  const drawn = () => Array.from({ length: swarm.mesh.geometry.instanceCount }, (_, i) => swarm.buffer.array[i * EACH]);
  /** what would be sent to the card, as the renderer does it: all of them, or the squares that `set` changed */
  const sent = () => {
    const some = swarm.buffer.updateRanges.map(({ start }) => start / EACH);
    swarm.buffer.clearUpdateRanges();
    swarm.mesh.onAfterRender(null!, null!, null!, null!, null!, null!);
    return some.length ? some : 'all';
  };
  return { swarm, drawn, sent };
}

it('draws those near enough, the furthest first', () => {
  const { swarm, drawn } = row([10, 300, 40, 900]);
  swarm.update(from(0));
  expect(drawn()).toEqual([300, 300, 40, 40, 10, 10]);
  swarm.update(from(1200));
  expect(drawn()).toEqual([900, 900]);
  swarm.update(from(5000));
  expect(swarm.mesh.visible).toBe(false);
});

it('leaves out the furthest when there are too many', () => {
  const { swarm, drawn } = row([10, 300, 40], { most: 5 });
  swarm.update(from(0));
  expect(drawn()).toEqual([40, 40, 10, 10]);
});

it('looks them up again only after a move', () => {
  const { swarm } = row([10]);
  swarm.update(from(0));
  const { version } = swarm.buffer;
  swarm.update(from(20));
  expect(swarm.buffer.version).toBe(version);
  swarm.update(from(40));
  expect(swarm.buffer.version).toBe(version + 1);
});

it('sends only what changed of its own squares, unless all of it has to go anyway', () => {
  const { swarm, drawn, sent } = row([10], { own: [Array<number>(EACH).fill(-1), Array<number>(EACH).fill(-2)] });
  swarm.update(from(0));
  expect(drawn()).toEqual([-1, -2, 10, 10]);
  expect(sent()).toBe('all');
  swarm.set(1, Array<number>(EACH).fill(-7));
  expect(drawn()).toEqual([-1, -7, 10, 10]);
  expect(sent()).toEqual([1]);
  // whichever of the two comes first in a frame
  swarm.update(from(100));
  swarm.set(0, Array<number>(EACH).fill(-8));
  expect(sent()).toBe('all');
  swarm.set(0, Array<number>(EACH).fill(-9));
  swarm.update(from(200));
  expect(sent()).toBe('all');
});

it('has smoke and fire where a kit says, however that is turned and sized', () => {
  const k = new Kit();
  k.push(10, 0, 0, Math.PI / 2, 0, 2);
  k.add(new THREE.BoxGeometry(), '#fff');
  k.smokes(0, 3, 1, CHIMNEY);
  k.burns(0, 1, 0, LOG_FIRE);
  const mesh = k.build(GREY)!;
  mesh.position.y = 100;
  const [smoke, flames] = [new Smoke(shared(0), SUN), new Flames(shared(0))];
  for (const x of [smoke, flames]) {
    x.take(mesh);
    x.update(from(0, 100));
  }
  const first = (x: Smoke | Flames, skip = 0) => Array.from((x.mesh.geometry.attributes.a as THREE.InterleavedBufferAttribute).data.array.slice(skip * EACH, (skip + 1) * EACH), (n) => Math.round(n * 1e3) / 1e3);
  const { a, instanceCount } = { a: first(smoke, smoke.mesh.geometry.instanceCount - CHIMNEY.puffs), instanceCount: smoke.mesh.geometry.instanceCount };
  expect(instanceCount).toBeGreaterThan(CHIMNEY.puffs);
  expect([a.slice(0, 3), a.slice(4, 6)]).toEqual([[12, 106, 0], [CHIMNEY.size * 2, CHIMNEY.rise * 2]]);
  const f = first(flames);
  expect([f.slice(0, 3), f[5]]).toEqual([[10, 102, 0], LOG_FIRE.tall * 2]);
  // and its light falls on what's round it
  expect(mesh.userData.lamps).toHaveLength(1);
});

it("won't let a kit smoke or burn that has nothing to show for it", () => {
  const k = new Kit();
  k.smokes(0, 0, 0, STEAM);
  expect(() => k.build(GREY)).toThrow();
});

it('lets the train puff again and again, for as long as each lasts', () => {
  const time = shared(5);
  const smoke = new Smoke(time, SUN);
  const { array } = (smoke.mesh.geometry.attributes.a as THREE.InterleavedBufferAttribute).data;
  const started = () => Array.from({ length: smoke.mesh.geometry.instanceCount }, (_, i) => array[i * EACH + 3]).filter((t) => t > 0);
  smoke.update(from(0));
  expect(started()).toEqual([]);
  for (let i = 0; i < 200; i++) {
    time.value += 0.1;
    smoke.puff(from(i), ENGINE);
  }
  // none that can still be seen has made way for another
  expect(Math.min(...started())).toBeLessThan(time.value - ENGINE.life);
});

it('leaves alone what the effects are told of what is behind it', () => {
  for (const { mesh } of [new Smoke(shared(0), SUN), new Flames(shared(0))])
    expect(mesh.material).toMatchObject({ transparent: true, depthWrite: false, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
});
