import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cow, deer, horse, ibex } from './animals';
import { ridgeTent } from './camp';
import { FRUITS, lavender, orchard, sunflowers, tulips, vines } from './fields';
import { house, type HouseSpec } from './houses';
import { eaves, TILES } from './jade/parts';
import { shop } from './jade/street';
import { Houses, house as townHouse, TOWN_WALLS } from './lake/houses';
import { Kit, rng } from './kit';
import { gable, lean, spire } from './roofs';
import { abbey } from './stonework';
import { canopy, type TreeSpec } from './trees';

// a pen that takes any stroke: the pictures themselves don't matter here
beforeAll(() => {
  const pen: object = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
});

const slope = (x: number, z: number) => x * 0.05 - z * 0.08;

/** builds something, checks every point of it is a real place, and gives back its size */
function sound(draw: (k: Kit, g: Kit) => void) {
  const [k, g] = [new Kit(), new Kit()];
  draw(k, g);
  // whatever moved into a frame of its own has moved back out
  expect(k.frame.equals(new THREE.Matrix4())).toBe(true);
  expect(g.frame.equals(new THREE.Matrix4())).toBe(true);
  const mesh = k.build(new THREE.MeshLambertMaterial())!;
  let tris = 0;
  mesh.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry;
    for (const name of Object.keys(geo.attributes)) expect([...geo.attributes[name].array].every(Number.isFinite)).toBe(true);
    if (o !== mesh) expect(geo.attributes.uv).toBeDefined();
    tris += geo.attributes.position.count / 3;
  });
  return { box: new THREE.Box3().setFromObject(mesh), tris, covered: mesh.children.length, plants: (mesh.userData.plants ?? []) as TreeSpec[] };
}

describe('what stands beside the road', () => {
  it.each([['cow', cow, 1.4], ['horse', horse, 1.6], ['deer', deer, 1.2], ['ibex', ibex, 1.1]] as const)('a %s stands on its feet, head up or down', (_n, animal, tall) => {
    for (const graze of [false, true]) {
      const { box } = sound((k) => animal(k, { s: 1, coat: '#8a5a33', dark: '#222222', horns: true, patched: true, graze }, rng(3)));
      expect(Math.abs(box.min.y)).toBeLessThan(0.12);
      expect(box.max.y).toBeGreaterThan(tall);
    }
  });

  const plain: HouseSpec = { w: 8, d: 6, h: 4, wall: '#ffffff', roof: { of: 'clay', color: '#b0533a' }, roofH: 3, stone: '#999999', window: '#ffcf6b', chimney: true };
  it.each(['cottage', 'cabin', 'barn', 'church', 'shed'] as const)('a %s has a covered roof, and its smoke comes out above it', (kind) => {
    let top: THREE.Vector3 | null = null;
    const { covered } = sound((k, g) => (top = house(k, g, { ...plain, kind, beams: '#4a3527' }, rng(5))));
    expect(covered).toBeGreaterThan(0);
    expect(top!.y).toBeGreaterThan(4 + 3);
  });

  it('a house without a chimney has no smoke', () => {
    sound((k, g) => expect(house(k, g, { ...plain, chimney: false }, rng(5))).toBeNull());
  });

  it.each(['clay', 'kawara', 'slate', 'asphalt', 'shake', 'thatch', 'metal', 'stone', 'brick', 'plaster', 'planks', 'setts', 'flags', 'snow', 'needles', 'leaves', 'bark', 'timber', 'gravel', 'canvas', 'rock'] as const)('%s covers every shape of roof', (of) => {
    const roof = { of, color: '#888888' };
    const { box } = sound((k) => {
      gable(k, roof, { w: 8, d: 6, h: 3, y: 4, wall: '#ffffff', trim: '#ffffff' });
      gable(k, roof, { w: 8, d: 6, h: 3, y: 4, z: 9, bent: true, wall: '#ffffff' });
      spire(k, roof, { wide: 4, h: 8, sides: 4, y: 7 });
      lean(k, roof, { w: 4, long: 2, y: 3, z: 3, tilt: 0.3 });
    });
    expect(box.max.y).toBeCloseTo(15, 1);
  });

  it.each([['tulips', tulips], ['lavender', lavender], ['sunflowers', sunflowers], ['vines', vines], ...FRUITS.map((f, i) => [`fruit trees ${i}`, (o: Parameters<typeof orchard>[0]) => orchard(o, f)] as const)] as const)(
    '%s stay in their field, with fewer pieces on the lightest graphics',
    (_n, plant) => {
      const field = (low: boolean) => sound((k) => plant({ k, ground: slope, rand: rng(7), low }));
      const [full, light] = [field(false), field(true)];
      // the forest draws trees and vines, and has simpler ones for that
      if (full.plants.length) expect(light.plants.length).toBe(full.plants.length);
      else expect(light.tris).toBeLessThan(full.tris);
      expect(full.tris).toBeLessThan(60_000);
      for (const v of [full.box.min.x, full.box.min.z, full.box.max.x, full.box.max.z]) expect(Math.abs(v)).toBeLessThan(21);
      for (const { kind, x, y, z, h, girth } of full.plants) {
        expect(Math.max(Math.abs(x), Math.abs(z)) + canopy(kind, h, girth)).toBeLessThan(21);
        expect(y).toBeCloseTo(slope(x, z), 0);
      }
    },
  );

  it('the abbey is built of stone', () => {
    const { box, covered } = sound((k, g) => abbey({ k, g, ground: slope, base: (x, z) => slope(x, z) - 0.5, rand: rng(9), glow: '#ffcf6b' }));
    expect(covered).toBeGreaterThan(0);
    expect(box.max.y).toBeGreaterThan(12);
  });

  it('town houses of every size are sound, by day and with their lights on', () => {
    for (let n = 0; n < 40; n++)
      for (const dusk of [false, true]) {
        const h = new Houses();
        h.push(n * 13, 2, -n * 7, n * 0.3);
        const it = townHouse(h, rng(n), dusk, { wide: 6.5 + (n % 5) * 0.8, deep: 9, floors: 2 + (n % 3), shop: n % 2 > 0, walls: TOWN_WALLS });
        h.pop();
        const width = () => new THREE.Box3().setFromObject(h.fine.build(new THREE.MeshLambertMaterial())!).getSize(new THREE.Vector3()).length();
        // what's on its sides goes on its own sides, wherever it stands
        for (const e of [-1, 1] as const) it.side(e);
        expect(width()).toBeLessThan(28);
        for (const kit of [h.solid, h.lit, h.fine]) expect(kit.frame.equals(new THREE.Matrix4())).toBe(true);
        expect(h.lit.build(new THREE.MeshBasicMaterial()) !== null).toBe(dusk);
      }
  });

  it("the details of a house don't change what the rest of the street looks like", () => {
    // the same luck left over, wherever it stands
    const left = [0, 500].map((x) => {
      const [h, rand] = [new Houses(), rng(8)];
      h.push(x, 0, 0, 0);
      townHouse(h, rand, true, { wide: 9, deep: 9, floors: 3, shop: true, walls: TOWN_WALLS });
      return rand();
    });
    expect(left[0]).toBe(left[1]);
  });
});

/** what's drawn, triangle by triangle, to look through */
function solid(draw: (k: Kit, g: Kit) => void) {
  const [k, g] = [new Kit(), new Kit()];
  draw(k, g);
  const ts: THREE.Triangle[] = [];
  for (const kit of [k, g])
    kit.build(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))?.traverse((o) => {
      const { index, attributes } = (o as THREE.Mesh).geometry;
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(attributes.position, index ? index.getX(i) : i);
      const n = index?.count ?? attributes.position.count;
      for (let i = 0; i < n; i += 3) ts.push(new THREE.Triangle(at(i), at(i + 1), at(i + 2)));
    });
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  /** Is there anything between the two points? `facing`: that shows its front that way */
  return (from: THREE.Vector3, to: THREE.Vector3, facing: boolean) => {
    ray.set(from, to.clone().sub(from).normalize());
    const far = from.distanceTo(to);
    return ts.some((t) => ray.intersectTriangle(t.a, t.b, t.c, facing, hit) && hit.distanceTo(from) < far);
  };
}
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('what stands beside the road has no gaps to look through', () => {
  it("nowhere can you see into Jadewater's shops, low or tall", () => {
    for (let n = 0; n < 12; n++) {
      const [w, two] = [7.5 + (n % 4) * 1.4, n % 3 === 0];
      const between = solid((k, g) => shop(k, g, rng(n), w, two, false));
      for (let a = 0; a < 16; a++)
        for (const up of [1.6, 3.4, 9]) {
          const eye = at(Math.sin(a * 0.3927) * 17, up, -4 + Math.cos(a * 0.3927) * 17);
          for (let x = 1.2 - w / 2; x < w / 2 - 1; x += 1.3) for (const y of [0.8, 2.4, 3.2, 3.5, 3.66, ...(two ? [5, 6] : [])]) expect(between(eye, at(x, y, -4), false), `shop ${n} at ${x.toFixed(1)}, ${y} from ${a}, ${up}`).toBe(true);
        }
    }
  });

  it('a curved roof has a ceiling, for those who look up from under it', () => {
    const between = solid((k) => eaves(k, TILES, { w: 10, d: 8, top: [3, 0], h: 3, y: 4 }));
    for (let x = -4.5; x <= 4.5; x += 0.75) for (let z = -3.5; z <= 3.5; z += 0.7) expect(between(at(x * 0.4, 1.6, z * 0.4), at(x, 9, z), true), `${x}, ${z}`).toBe(true);
  });

  it('a tent has walls on both sides', () => {
    const between = solid((k) => ridgeTent(k, '#d9483b'));
    for (const side of [-1, 1]) for (const x of [-1.4, -0.6, 0.3, 1.2]) for (const y of [0.4, 0.9, 1.3]) expect(between(at(x, 1.7, side * 9), at(x, y, 0), true), `${x}, ${y} from ${side}`).toBe(true);
  });
});
