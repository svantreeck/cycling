import * as THREE from 'three/webgpu';
import { lies } from './effects';
import { sizeOf } from './farParts';
import type { Glance } from './hidden';
import { Kit } from './kit';
import { moves, Scenery } from './scenery';

const VERTICES = 36;
const at = (x: number) => new THREE.Vector3(x, 0, 0);
/** how big something 1 m away has to be */
const PIXEL = 0.001;

/** a house of three parts, listed from the smallest */
function house(x = 0, sides = [0.1, 1, 10], mat: THREE.Material = new THREE.MeshLambertMaterial()) {
  const kit = new Kit();
  for (const side of sides) kit.add(new THREE.BoxGeometry(side, side, side), '#888');
  const mesh = kit.build(mat)!;
  mesh.position.x = x;
  return mesh;
}

function recorded(...things: THREE.Object3D[]) {
  const scene = new THREE.Scene().add(...things);
  const scenery = new Scenery();
  scenery.take(scene, [], [], { first: true, mirrored: true });
  const groups = () => scenery.group.children as THREE.BundleGroup[];
  return {
    scene,
    scenery,
    /** how many parts are drawn from there: before anything else, in color, and in the water */
    from(x: number, least = PIXEL, lit = least) {
      scenery.update(at(x), { view: { least, lit }, mirror: { least: 4 * least, lit } });
      return groups().map((g) => (g.children as THREE.Mesh[]).reduce((n, m) => n + (m.visible ? Math.min(m.geometry.drawRange.count, 3 * VERTICES) / VERTICES : 0), 0));
    },
    groups,
  };
}
const color = (all: number[]) => all[1];

it('draws all of a building up close, and less of it farther off, and all of it again on the way back', () => {
  const { from } = recorded(house());
  expect([0, 50, 500, 5000, 0].map((x) => color(from(x)))).toEqual([3, 3, 2, 1, 3]);
});

it('draws less of it in the water, and only the largest parts before anything else, if near', () => {
  const { from, groups } = recorded(house());
  expect(from(50)).toEqual([1, 3, 2]);
  expect(from(3000)[0]).toBe(0);
  const [first] = groups()[0].children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  expect(first.material).toMatchObject({ colorWrite: false, polygonOffset: true });
  expect(first.material.polygonOffsetFactor).toBeGreaterThan(0);
});

it('never leaves out a part bigger than asked', () => {
  const { from } = recorded(house());
  const small = sizeOf(new THREE.BoxGeometry(0.1, 0.1, 0.1).toNonIndexed().getAttribute('position').array);
  for (let x = 20; x < 3000; x *= 1.1) {
    const n = color(from(x));
    if (small > x * PIXEL) expect(n).toBe(3);
  }
});

it('goes by where the building stands', () => {
  const { from } = recorded(house(5000));
  expect(color(from(5000))).toBe(3);
  expect(color(from(0))).toBe(1);
});

it('has a limit of its own for lights', () => {
  // these are: nothing lights them. Nor are they drawn first
  const { from } = recorded(house(0, undefined, new THREE.MeshBasicMaterial()));
  expect(from(500, 0.01, 0.0001)[0]).toBe(3);
});

it('records a cell again only when what is drawn in it changes', () => {
  const { from, groups } = recorded(house());
  from(0);
  const was = groups().map((g) => g.version);
  from(1.5);
  expect(groups().map((g) => g.version)).toEqual(was);
  from(5000);
  expect(groups()[1].version).toBeGreaterThan(was[1]);
});

it('leaves what moves in the scene, and what is see-through, and says what moves after all', () => {
  const [stays, turns, glass, forgotten] = [house(), house(), house(0, [1], new THREE.MeshLambertMaterial({ transparent: true })), house()];
  const { scene, scenery } = recorded(stays, moves(turns), glass, forgotten);
  expect([stays, turns, glass, forgotten].map((o) => o.parent === scene)).toEqual([false, true, true, false]);
  expect(scenery.astray()).toEqual([]);
  turns.rotation.z = forgotten.rotation.z = 1;
  expect(scenery.astray()).toEqual([forgotten]);
});

/** `n` posts `size` m big, in one place */
function posts(size: number, n = 3) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshLambertMaterial(), n);
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4());
  return mesh;
}

it('records what lies on the land as well, and draws it once the land is, but nothing else that shows what is behind it', () => {
  const [snow, smoke] = [lies(new THREE.MeshLambertMaterial({ transparent: true })), new THREE.MeshLambertMaterial({ transparent: true })].map((mat) => house(0, [1], mat));
  const { scenery, scene, from } = recorded(snow, smoke, house());
  from(20);
  expect([snow, smoke].map((o) => o.parent === scene)).toEqual([false, true]);
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 1000);
  camera.position.x = 20;
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  for (const as of ['view', 'mirror'] as const) {
    scenery.seenBy(camera, as);
    const order = (scenery.group.children as THREE.BundleGroup[]).flatMap((g) => (g.children as THREE.Mesh[]).map((m) => (m.material as THREE.Material).transparent));
    expect(order.length).toBeGreaterThan(1);
    expect(order.indexOf(true)).toBe(order.length - 1);
  }
});

it('leaves out many of the same at once, when one of them would be too small to see', () => {
  const { from, scenery } = recorded(posts(1));
  expect(from(100)[0]).toBeGreaterThan(0);
  expect(from(5000)[0]).toBe(0);
  // nor is there then anything to look through
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 10_000);
  camera.position.x = 5000;
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  scenery.seenBy(camera, 'view');
  expect(scenery.group.children.some((g) => g.visible)).toBe(false);
});

it('splits many of the same that are spread out, and draws those in view', () => {
  const [far, near] = [posts(4, 200), posts(4, 200)];
  const tint = new THREE.Color();
  for (let i = 0; i < 200; i++) {
    far.setMatrixAt(i, new THREE.Matrix4().setPosition(i * 25 - 2500, 0, 0));
    far.setColorAt(i, tint.setScalar(i / 256));
  }
  const { scenery, from } = recorded(far, near);
  from(0);
  const drawn = () => (scenery.group.children as THREE.BundleGroup[]).flatMap((g) => g.children as THREE.InstancedMesh[]);
  // the water has copies that share theirs
  const all = [...new Map(drawn().filter((m) => m.instanceColor).map((m) => [m.instanceMatrix, m])).values()];
  // everyone is there once, with their own color, and room for as many in each, so that they share a shader
  const where = all.flatMap((m) => Array.from({ length: m.count }, (_, i) => [m.instanceMatrix.array[i * 16 + 12], m.instanceColor!.array[i * 3] * 256]));
  expect(where.sort(([a], [b]) => a - b)).toEqual(Array.from({ length: 200 }, (_, i) => [i * 25 - 2500, i]));
  expect(new Set(all.map((m) => m.instanceMatrix.count)).size).toBe(1);
  expect(scenery.astray()).toEqual([]);

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 10_000);
  camera.lookAt(1, 0, 0);
  camera.updateMatrixWorld();
  scenery.seenBy(camera, 'view');
  expect(drawn().some((m) => m.count === 200)).toBe(true);
  expect(drawn().filter((m) => m.instanceColor).reduce((n, m) => n + m.count, 0)).toBeLessThan(115);
});

it('has parts cast a shadow only where they are big enough to show in it', () => {
  const [casts, not] = [house(), house()];
  casts.castShadow = true;
  const { scenery } = recorded(casts, not);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.z = 50;
  camera.updateMatrixWorld();
  const drawn = (as: 'sharp' | 'mid' | 'wide') => {
    scenery.seenBy(camera, as);
    return (scenery.group.children as THREE.BundleGroup[]).flatMap((g) => g.children as THREE.Mesh[]).filter((m) => m.visible && m.castShadow).map((m) => Math.min(m.geometry.drawRange.count, 3 * VERTICES) / VERTICES);
  };
  scenery.update(camera.position, { view: { least: PIXEL, lit: PIXEL }, mid: 0.3, wide: 2 });
  expect([drawn('sharp'), drawn('mid'), drawn('wide')]).toEqual([[3], [2], [1]]);
  // once it's known how big that is, also without moving
  scenery.update(camera.position, { view: { least: PIXEL, lit: PIXEL }, mid: 0.03, wide: 0.3 });
  expect([drawn('mid'), drawn('wide')]).toEqual([[3], [2]]);
});

it('draws only what is large in the thick of the haze', () => {
  const { scenery } = recorded(posts(4));
  const seen = (hazeM: number) => {
    scenery.update(at(0), { view: { least: PIXEL, lit: PIXEL }, hazeM });
    scenery.update(at(3000), { view: { least: PIXEL, lit: PIXEL }, hazeM });
    return scenery.group.children[0].children[0].visible;
  };
  expect([seen(4000), seen(1000)]).toEqual([true, false]);
});

describe('what comes into view', () => {
  /** a camera there, looking along x to where everything stands, or away from it */
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50_000);
  const look = (x: number) => {
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld();
  };
  // each in a cell of its own, with many things in it
  const crowded = (x: number) => Array.from({ length: 40 }, () => house(x, [50]));

  it('is drawn over a few frames when there is a lot of it, but at once if it is near', () => {
    const { scenery, from } = recorded(...[70, 1000, 2000, 3000, 4000].flatMap(crowded));
    const shown = () => {
      scenery.seenBy(camera, 'view');
      return scenery.group.children.filter((g) => g.visible && g.children.some((m) => (m as THREE.Mesh).material !== undefined && ((m as THREE.Mesh).material as THREE.Material).colorWrite)).length;
    };
    look(-1);
    from(0);
    expect(shown()).toBe(0);
    look(1);
    const seen = Array.from({ length: 4 }, () => (from(0), shown()));
    expect(seen[0]).toBeLessThan(5);
    expect(seen.at(-1)).toBe(5);
    expect(seen).toEqual([...seen].sort());
    // and it stays, when more of it is to be drawn
    from(10);
    expect(shown()).toBe(5);
  });

  it('is left out while it is hidden, once it has been recorded for when it shows, and what is round the corner is recorded too', () => {
    const { scenery, from } = recorded(house(100, [5]), house(600, [5]), house(-300, [5]));
    const behind = (x: number) => scenery.group.children.some((g) => g.children.some((m) => Math.abs((m as THREE.Mesh).matrixWorld.elements[12] - x) < 1));
    const see = (x: number, hidden: number) => {
      scenery.glance = { version: hidden, glance: { hides: (b: THREE.Box3) => b.min.x > hidden } as Glance };
      look(x);
      from(0);
      scenery.seenBy(camera, 'view');
      return [100, 600, -300].map(behind);
    };
    const seen = Array.from({ length: 4 }, () => see(1, 300));
    // each was recorded once
    expect([1, 2].map((i) => seen.filter((s) => s[i]).length)).toEqual([1, 1]);
    expect(seen.at(-1)).toEqual([true, false, false]);
    expect(see(1, 1000)).toEqual([true, true, false]);
    expect(see(-1, 1000)).toEqual([false, false, true]);
  });

  it('is let go once nobody has seen it for long and it is far off, and recorded anew when it is back', () => {
    const { scenery, from } = recorded(house(100, [5]));
    const see = (x: number) => {
      from(x);
      camera.position.set(x, 0, 0);
      look(x < 100 ? 200 : x + 1);
      scenery.seenBy(camera, 'view');
      return scenery.group.children.find((g) => g.children.some((m) => ((m as THREE.Mesh).material as THREE.Material).colorWrite));
    };
    const first = see(0)!;
    const mesh = first.children[0];
    let gone = 0;
    (mesh as THREE.Object3D<THREE.Object3DEventMap & { dispose: object }>).addEventListener('dispose', () => gone++);
    // out of view, but near
    for (let i = 0; i < 2000; i++) see(300);
    expect(gone).toBe(0);
    for (let i = 0; i < 2000; i++) see(3000);
    expect(gone).toBe(1);
    const again = see(0)!;
    expect(again).not.toBe(first);
    expect(again.children).toContain(mesh);
    camera.position.set(0, 0, 0);
  });

  it('is rehearsed: one of each kind that shares a shader, as each camera sees it in turn', () => {
    const [a, b, like] = [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial({ transparent: false, alphaTest: 0.5 }), new THREE.MeshLambertMaterial({ color: 'red' })];
    const { scene, scenery } = recorded(house(100, [1], a), house(200, [1], like), house(5000, [1], b));
    scenery.startRehearsing(at(0));
    const seen: [number, string[]][] = [];
    for (let i = 0; i < 8; i++) {
      scenery.rehearse(scene);
      const guest = scene.children.at(-1) as THREE.Mesh;
      if (guest as THREE.Object3D === scenery.group) break;
      // for how far off things are alone
      if (!(guest.material as THREE.Material).colorWrite) continue;
      seen.push([guest.matrixWorld.elements[12], (['view', 'mid', 'mirror'] as const).filter((as) => (scenery.seenBy(camera, as), guest.visible))]);
    }
    expect(seen).toEqual([[100, ['view']], [100, ['mirror']], [5000, ['view']], [5000, ['mirror']]]);
    expect(scenery.rehearsing).toBe(false);
  });

  it('is rehearsed all together before you set off, with what else there is', () => {
    const { scene, scenery } = recorded(house(100, [1], new THREE.MeshLambertMaterial()), house(5000, [1], new THREE.MeshBasicMaterial()));
    const flock = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ transparent: true }), 5000);
    scenery.startRehearsing(at(0), [new THREE.Group().add(flock)]);
    const before = scene.children.length;
    scenery.rehearse(scene, true);
    const guests = (scene.children.slice(before) as THREE.InstancedMesh[]).filter((g) => (g.material as THREE.Material).colorWrite);
    expect(guests).toHaveLength(3);
    for (const as of ['view', 'mirror'] as const) {
      scenery.seenBy(camera, as);
      expect(guests.every((g) => g.visible)).toBe(true);
    }
    // a whole flock's places would take a lot of memory
    expect(guests.find((g) => g.isInstancedMesh)!.instanceMatrix.count).toBe(1);
    scenery.rehearse(scene, true);
    expect(scene.children).toHaveLength(before);
    expect(scenery.rehearsing).toBe(false);
  });

  it('has its pictures painted as you come near, the nearest first, each once', () => {
    const signs = [300, 100, 900].map((x) => house(x, [1], new THREE.MeshLambertMaterial({ map: Object.assign(new THREE.Texture(), { name: `${x}` }) })));
    const { scenery, from } = recorded(...signs);
    from(0);
    const sent: string[] = [];
    const renderer = { initTexture: (t: THREE.Texture) => void sent.push(t.name) };
    while (scenery.paintAhead(renderer, 500));
    expect(sent).toEqual(['100', '300']);
    from(700);
    while (scenery.paintAhead(renderer, 500));
    expect(sent).toEqual(['100', '300', '900']);
  });
});
