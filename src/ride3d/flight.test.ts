import * as THREE from 'three/webgpu';
import { beatAt, eight, flownUp, Loop, round, thereAndBack } from './flight';

/** hills up to 24 m high, 300 m apart */
const hills = (x: number, z: number) => 12 * Math.sin(x / 48) + 12 * Math.cos(z / 55);
const LOOPS: [string, Loop][] = [
  ['round', new Loop(round(40, -20, 40, 0.24, 1.3), 15).over(hills, 16)],
  ['there and back', new Loop(thereAndBack(500, 300, [0.8, 0.6], 150, 65), 20).over(hills, 18, { level: 0.35 })],
  ['an eight', new Loop(eight(-300, 80, [0.6, -0.8], 60, 25), 9).over(hills, 3, { wide: 5, level: 0.2 })],
];

it('birds go round their ways at an even pace, without a jerk anywhere, and end where they began', () => {
  for (const [name, loop] of LOOPS) {
    const at = Array.from({ length: Math.round(loop.lengthM) + 3 }, (_, s) => loop.at(s, new THREE.Vector3()));
    const steps = at.slice(1).map((p, i) => Math.hypot(p.x - at[i].x, p.z - at[i].z));
    expect(Math.min(...steps), name).toBeGreaterThan(0.72);
    expect(Math.max(...steps), name).toBeLessThan(1.12);
    // how much the way turns from one meter to the next hardly changes over the next
    const turns = at.slice(2).map((p, i) => new THREE.Vector3().addVectors(at[i], p).addScaledVector(at[i + 1], -2));
    expect(Math.max(...turns.slice(1).map((t, i) => t.distanceTo(turns[i]))), name).toBeLessThan(0.02);
    expect(loop.at(loop.lengthM * 3 + 5, new THREE.Vector3()).distanceTo(at[5]), name).toBeLessThan(1e-6);
    expect(loop.at(5 - loop.lengthM * 2, new THREE.Vector3()).distanceTo(at[5]), name).toBeLessThan(1e-6);
    // which way it says it goes is where it goes
    const way = new THREE.Vector3();
    loop.at(20, new THREE.Vector3(), way);
    expect(way.normalize().dot(at[21].clone().sub(at[19]).normalize()), name).toBeGreaterThan(0.999);
  }
});

it('they keep as high over the land as they are meant to, everywhere', () => {
  const least = [16, 18, 3];
  LOOPS.forEach(([name, loop], k) => {
    const p = new THREE.Vector3();
    for (let s = 0; s < loop.lengthM; s += 2) {
      loop.at(s, p);
      expect(p.y - hills(p.x, p.z), `${name} at ${s}`).toBeGreaterThan(least[k] - 0.6);
    }
  });
});

it('wings go up and down with the hand trailing behind, and are held still in a glide', () => {
  const beats = Array.from({ length: 4000 }, (_, i) => beatAt('hawk', i * 0.01, 0.3, { inner: 0, outer: 0, lift: 0 }));
  const inner = beats.map((b) => b.inner);
  expect(Math.max(...inner)).toBeGreaterThan(0.35);
  // most of the time nothing much moves
  const moves = inner.slice(1).map((a, i) => Math.abs(a - inner[i]) / 0.01);
  expect(moves.filter((m) => m < 0.6).length / moves.length).toBeGreaterThan(0.7);
  const geese = Array.from({ length: 400 }, (_, i) => beatAt('goose', i * 0.01, 0.3, { inner: 0, outer: 0, lift: 0 }));
  geese.slice(1).forEach((b, i) => {
    const goesUp = b.inner - geese[i].inner;
    if (Math.abs(goesUp) > 0.06) expect(Math.sign(goesUp)).toBe(-Math.sign(b.outer - b.inner));
  });
});

it('one that takes off starts from where it stood, and ends up with the others', () => {
  const [joined, out] = [new THREE.Vector3(60, 18, 20), new THREE.Vector3()];
  flownUp([1, 2, 3], [0, 1], 9, 0, joined, out);
  expect(out.distanceTo(new THREE.Vector3(1, 2, 3))).toBeLessThan(1e-9);
  const heights = Array.from({ length: 10 }, (_, i) => flownUp([1, 2, 3], [0, 1], 9, i * 0.2, joined, out).y);
  heights.slice(1).forEach((y, i) => expect(y).toBeGreaterThan(heights[i]));
  expect(flownUp([1, 2, 3], [0, 1], 9, 7, joined, out).distanceTo(joined)).toBeLessThan(1e-9);
});
