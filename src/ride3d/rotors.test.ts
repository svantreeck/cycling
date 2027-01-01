import * as THREE from 'three/webgpu';
import { Kit } from './kit';
import { blades, sails, TURNS } from './rotors';

// a pen that takes any stroke: the cloth's picture itself doesn't matter here
const pen: object = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
afterAll(() => void vi.unstubAllGlobals());

/** Of the arm that points up: how far it reaches to the side that goes first, and to the side that comes after (m), and how much nearer the wind the first is. */
function edges(draw: (k: Kit) => void, turns: 1 | -1, from: number, to: number) {
  const k = new Kit();
  draw(k);
  const p = (k.build(new THREE.MeshLambertMaterial({ vertexColors: true })) as THREE.Mesh).geometry.getAttribute('position');
  let [first, last] = [{ out: 0, z: 0 }, { out: 0, z: 0 }];
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < from || p.getY(i) > to || Math.abs(p.getX(i)) > 3) continue;
    // turning counterclockwise takes what's at the top to the left
    const out = -turns * p.getX(i);
    if (out > first.out) first = { out, z: p.getZ(i) };
    if (-out > last.out) last = { out: -out, z: p.getZ(i) };
  }
  return { first: first.out, last: last.out, nearer: first.z - last.z };
}

it.each([
  ['a windmill', sails, TURNS.windmill, 3, 9.7],
  ['a wind turbine', blades, TURNS.turbine, 4, 8],
] as const)('has %s turn with its narrow side first, and that side into the wind', (_, draw, turns, from, to) => {
  const { first, last, nearer } = edges(draw, turns, from, to);
  expect(first).toBeGreaterThan(0.2);
  expect(last).toBeGreaterThan(first * 1.8);
  expect(nearer).toBeGreaterThan(0.1);
});

it('turns old windmills counterclockwise and wind turbines clockwise', () => {
  expect(TURNS).toEqual({ windmill: 1, turbine: -1 });
});
