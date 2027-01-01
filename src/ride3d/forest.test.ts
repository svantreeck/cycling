import * as THREE from 'three/webgpu';
import { WILD } from './crowns';
import { Forest, SHADED_M } from './forest';
import { PLANTED } from './garden';
import { EACH } from './greens';
import { PART, type Several } from './handover';
import type { Glance } from './hidden';
import { TREE_KINDS, type TreeSpec } from './trees';
import { Wind } from './wind';

// a pen that takes any stroke
const pen: object = new Proxy({}, { get: () => () => {}, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const { ends: ENDS } = WILD;
const N = 400;
/** a tree every 5 m along x, of each kind in turn */
const row = (n = N): TreeSpec[] =>
  Array.from({ length: n }, (_, i) => ({ kind: TREE_KINDS[i % 5], x: i * 5, y: 0, z: 0, h: 10, girth: 1, rot: 0, color: new THREE.Color(i / n, 0, 0) }));
const light = { sun: new THREE.Vector3(0.5, 0.7, 0.5).normalize(), ground: () => 0 };
function forest(low = false, specs = row(), by = light) {
  const f = new Forest(low, new Wind(), by);
  f.plant(specs);
  return f;
}
/** on a screen as sharp as an iPad's, or so many times as sharp */
const pixel = (sharp = 1) => 1 / (1312 * sharp);

type Drawn = { x: number; corners: number; end: number };
const meshes = (g: THREE.Object3D) => g.children as THREE.Mesh<THREE.InstancedBufferGeometry>[];
const numbers = (mesh: THREE.Mesh) => (mesh.geometry.getAttribute('spot') as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer;
/** what the graphics card is told of each tree that's drawn of a group, and how many corners the triangles of its shape have */
const told = (g: THREE.Object3D) =>
  meshes(g).flatMap((mesh) => {
    const { array } = numbers(mesh);
    const { n, numbers: p } = mesh.userData.several as Several;
    expect(mesh.visible).toBe(n > 0);
    return Array.from({ length: n }, (_, k) => [...p.slice(k * PART)]).flatMap(([corners, times, , , from]) => {
      expect(times).toBeGreaterThan(0);
      return Array.from({ length: times }, (_, i) => ({ corners, all: [...array.slice((from + i) * EACH, (from + i + 1) * EACH)] }));
    });
  });
/** what's drawn of a group of the forest's: where each tree is (its x), and up to where it has that shape */
const inIt = (g: THREE.Object3D): Drawn[] =>
  told(g).map(({ corners, all }) => {
    const [x, end, red] = [0, 7, 8].map((k) => all[k]);
    // it kept its own color wherever it was moved to
    expect(red).toBeCloseTo(x / 5 / N, 5);
    return { x, corners, end };
  }).sort((a, b) => a.x - b.x);
const crowns = (f: Forest) => inIt(f.group.children[0]);
const shades = (f: Forest) => f.group.children.slice(1).map(inIt);
const at = (all: Drawn[]) => all.map(({ x }) => x);

/** a camera 3 m up at (x, z), looking along `yaw`: 0 is down the row */
function camera(x: number, z = 0, yaw = 0) {
  const c = new THREE.PerspectiveCamera(60, 1.6, 0.5, 6000);
  c.position.set(x, 3, z);
  c.lookAt(x + Math.cos(yaw), 3, z + Math.sin(yaw));
  return c;
}

it('draws every tree in view once, in the shape for how far off it is, wherever the camera goes and turns', () => {
  const f = forest();
  for (const x of [0, 30, 60, 1000, 1995, 400, -5000])
    for (const yaw of [0, Math.PI, 1.2, -1.2]) {
      const c = camera(x, 0, yaw);
      f.update(c, null);
      const all = crowns(f);
      expect(new Set(at(all)).size).toBe(all.length);
      const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (const { x: tx } of row()) if ([0, 5, 10].some((y) => view.containsPoint(new THREE.Vector3(tx, y, 0)))) expect(at(all)).toContain(tx);
      for (const t of all) expect(t.end).toBe(Math.min(1e9, ENDS.find((end) => Math.abs(t.x - x) < end)!));
    }
});

it('keeps up with a camera that goes past them: none is in the shape for another distance by more than a few meters', () => {
  const f = forest();
  for (let x = -40; x < 700; x += 0.7) {
    f.update(camera(x), null);
    for (const { x: tx, end } of crowns(f)) {
      const m = Math.abs(tx - x);
      expect(m - end).toBeLessThan(end > ENDS[1] ? 4 : 0.01);
    }
  }
});

it('draws none of the trees behind the camera, but for those close by', () => {
  const f = forest();
  f.update(camera(1000), null);
  expect(at(crowns(f))[0]).toBeGreaterThan(900);
  // and finds them again on turning round, without the camera moving
  f.update(camera(1000, 0, Math.PI), null);
  expect(at(crowns(f))[0]).toBe(0);
  expect(at(crowns(f)).at(-1)).toBeLessThan(1100);
});

it('draws every tree in view while the camera goes round someone, never far from where it was', () => {
  // a wood, with each tree at an x of its own
  const wood = Array.from({ length: 900 }, (_, i): TreeSpec => ({ ...row(5)[i % 5], x: (i % 30) * 9 + Math.floor(i / 30) * 0.125, z: Math.floor(i / 30) * 9 - 135 }));
  const missing = new Set<string>();
  // some of them pass the distance where they get simpler while others beside them come into view
  for (let x = 120; x < 150; x += 2) {
    const f = forest(false, wood);
    for (let turn = 0; turn < 2 * Math.PI; turn += 0.05) {
      const c = camera(x - 3 * Math.cos(turn), -3 * Math.sin(turn), turn);
      f.update(c, null);
      const drawn = new Set(told(f.group.children[0]).map(({ all }) => all[0]));
      const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (const t of wood) if (!drawn.has(t.x) && view.containsPoint(new THREE.Vector3(t.x, 5, t.z))) missing.add(`${t.x}, from ${x} turned ${turn.toFixed(2)}`);
    }
  }
  expect([...missing]).toEqual([]);
});

it('gives them more detail the sharper the picture is, without waiting for the camera to move', () => {
  const f = forest();
  const near = () => crowns(f).filter(({ end }) => end === ENDS[0]).length;
  const c = camera(1000);
  const counts = [0.5, 1, 1.3].map((sharp) => (f.update(c, null, Infinity, undefined, pixel(sharp)), near()));
  expect(counts[1]).toBeGreaterThan(counts[0]);
  expect(counts[2]).toBeGreaterThan(counts[1]);
});

it('has simple shapes cast the shadows, for the sun only, of the trees nearby, in view or not', () => {
  const f = forest();
  f.update(camera(1000), null);
  const [near, far] = shades(f).map(at);
  expect(new Set([...near, ...far]).size).toBe(near.length + far.length);
  // some of those behind you cast one into view
  expect(Math.min(...near)).toBeLessThan(1000);
  expect(Math.max(...near)).toBeLessThanOrEqual(Math.min(...far));
  expect(Math.max(...far)).toBeLessThan(1000 + SHADED_M + 60);
  for (let x = 1000; x < 1000 + SHADED_M - 5; x += 5) expect([...near, ...far]).toContain(x);
  const [all, ...some] = f.group.children;
  expect(meshes(all).some((m) => m.castShadow)).toBe(false);
  expect(some.flatMap(meshes).every((m) => m.castShadow && !m.receiveShadow)).toBe(true);
  const seen = (as: Parameters<Forest['seenBy']>[0]) => (f.seenBy(as), f.group.children.map((g) => g.visible));
  expect(seen('view')).toEqual([true, false, false]);
  expect(seen('mirror')).toEqual([true, false, false]);
  expect(seen('sharp')).toEqual([false, true, false]);
  expect(seen('mid')).toEqual([false, true, false]);
  expect(seen('wide')).toEqual([false, true, true]);
});

it('leaves out trees behind a hill, but not their shadows; once in sight they stay a while', () => {
  const f = forest();
  const look = (yes: boolean, version: number) => ({ glance: { hidesFar: () => yes } as unknown as Glance, version });
  const c = camera(0);
  const far = () => crowns(f).filter(({ x }) => x > 150).length;
  f.update(c, null);
  const before = far();
  const shaded = shades(f).flat().length;
  expect(before).toBeGreaterThan(300);
  f.update(c, null, Infinity, look(true, 1));
  expect(far()).toBe(0);
  expect(shades(f).flat().length).toBe(shaded);
  // shown at once, and not hidden again by every other look
  f.update(c, null, Infinity, look(false, 2));
  expect(far()).toBe(before);
  for (let v = 3; v < 15; v++) f.update(c, null, Infinity, look(v % 2 === 1, v));
  expect(far()).toBe(before);
  f.update(c, null, Infinity, look(true, 40));
  expect(far()).toBe(0);
});

it('finds out at once that whole stretches of woods are behind a hill, and not one square more', () => {
  const [wide, deep] = [40, 100];
  const specs = Array.from({ length: wide * deep }, (_, i) => ({ ...row(1)[0], x: 100 + Math.floor(i / wide) * 16, z: ((i % wide) - wide / 2) * 16, color: new THREE.Color(0, 0, 0) }));
  const f = forest(false, specs);
  const HILL = 600;
  let asked = 0;
  const glance = { hidesFar: ({ x, hx }: { x: number; hx: number }) => (asked++, x - hx > HILL) } as unknown as Glance;
  const c = camera(0);
  c.updateMatrixWorld();
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  const inView = specs.filter(({ x, z }) => view.containsPoint(new THREE.Vector3(x, 5, z)));
  f.update(c, null, Infinity, { glance, version: 1 });
  const drawn = new Set(told(f.group.children[0]).map(({ all: [x, , z] }) => `${x} ${z}`));
  const isDrawn = ({ x, z }: { x: number; z: number }) => drawn.has(`${x} ${z}`);
  // up to a square of land beyond the hill, some of which can still be seen
  expect(inView.filter((t) => t.x <= HILL && !isDrawn(t))).toEqual([]);
  expect(inView.filter((t) => t.x > HILL + 60 && isDrawn(t))).toEqual([]);
  const squares = new Set(inView.map(({ x, z }) => `${Math.floor(x / 48)} ${Math.floor(z / 48)}`)).size;
  expect(asked).toBeLessThan(squares * 0.7);
});

it('tells the graphics card of many changed trees in few pieces, with all of them in there', () => {
  const f = forest();
  f.update(camera(0), null);
  const all = f.group.children.flatMap(meshes);
  const lists = () => new Set(all.map(numbers));
  /** which of a list's trees are drawn, by stand */
  const drawn = (list: object) => all.filter((m) => numbers(m) === list).flatMap((m) => { const { n, numbers: p } = m.userData.several as Several; return Array.from({ length: n }, (_, k) => ({ from: p[k * PART + 4], n: p[k * PART + 1] })); });
  const before = new Map([...lists()].map((l) => (l.clearUpdateRanges(), [l, l.array.slice()])));
  f.update(camera(300), null);
  expect(lists()).toEqual(new Set(before.keys()));
  let [pieces, stands] = [0, 0];
  for (const [list, was] of before) {
    const { array, updateRanges: sent } = list;
    pieces += sent.length;
    for (const { from, n } of drawn(list)) {
      stands++;
      for (let k = from * EACH; k < (from + n) * EACH; k++) if (array[k] !== was[k]) expect(sent.some((r) => k >= r.start && k < r.start + r.count)).toBe(true);
    }
  }
  expect(pieces).toBeGreaterThan(0);
  expect(pieces).toBeLessThanOrEqual(stands * 2);
});

it('finds trees that come out of the haze as the camera goes on, or as the haze lifts', () => {
  const f = forest();
  const last = () => at(crowns(f)).at(-1)!;
  for (let x = 0; x <= 500; x += 7) {
    f.update(camera(x), null, 600);
    expect(last()).toBeGreaterThan(x + 540);
    expect(last()).toBeLessThan(x + 700);
  }
  for (let haze = 600; haze <= 1200; haze += 40) {
    f.update(camera(500), null, haze);
    expect(last()).toBeGreaterThan(500 + haze - 60);
  }
});

it('makes do with fewer triangles and no shadows on low graphics, also when they drop to it', () => {
  const tris = (f: Forest) => crowns(f).reduce((n, { corners }) => n + corners / 3, 0);
  const [f, low] = [forest(), forest(true)];
  const c = camera(1000);
  for (const x of [f, low]) x.update(c, null, Infinity, undefined, pixel());
  const before = tris(f);
  expect(tris(low)).toBeLessThan(before * 0.7);
  f.setLow();
  f.update(c, null, Infinity, undefined, pixel());
  expect(tris(f)).toBe(tris(low));
  expect(at(crowns(f))).toEqual(at(crowns(low)));
  expect(shades(f).flat().length + shades(low).flat().length).toBe(0);
});

it('puts trees planted later beside those already drawn, which stay as they are', () => {
  const f = forest(false, row().slice(0, 200));
  f.update(camera(900), null);
  const before = crowns(f);
  f.take(Object.assign(new THREE.Group(), { userData: { plants: row().slice(200) } }));
  f.update(camera(900), null);
  const after = crowns(f);
  expect(after.filter(({ x }) => x < 1000).map(({ x, end }) => [x, end])).toEqual(before.map(({ x, end }) => [x, end]));
  expect(at(after).slice(before.length)).toEqual(at(crowns(forestAt(900))).filter((x) => x >= 1000));
});
const forestAt = (x: number) => {
  const f = forest();
  f.update(camera(x), null);
  return f;
};

it('tells the graphics card how far up each of them is in the shade of the others', () => {
  // the sun is low, and right behind the row from where it begins
  const f = forest(false, row(20), { ...light, sun: new THREE.Vector3(-0.95, 0.3, 0).normalize() });
  f.update(camera(-30), null);
  const lies = told(f.group.children[0]).map(({ all }) => ({ x: all[0], shade: all[6] }));
  expect(lies.length).toBe(20);
  for (const { x, shade } of lies) x ? expect(shade, `at ${x}`).toBeGreaterThan(0.2) : expect(shade).toBe(0);
});

describe('what people plant', () => {
  const plant = (o: Partial<TreeSpec> = {}): TreeSpec => ({ kind: 'hedge', x: 0, y: 0, z: 0, h: 1, girth: 1, rot: 0, color: new THREE.Color(), ...o });
  /** where each of those drawn is, how tall it is, and the way it's turned */
  const drawn = (f: Forest) =>
    told(f.group.children[0]).map(({ corners, all: [x, y, z, h, c, s] }) => ({ x, y, z, h, rot: Math.atan2(s, c), corners }));

  it('grows where it was planted in a thing, wherever that stands and however it is turned', () => {
    const [outer, inner] = [new THREE.Group(), new THREE.Group()];
    outer.position.set(20, 3, -5);
    outer.rotation.y = 0.7;
    outer.scale.setScalar(1.3);
    inner.position.set(2, 1, 4);
    inner.rotation.y = -0.2;
    outer.add(inner);
    inner.userData.plants = [plant({ x: 1, y: 0.5, z: -2, h: 1.5, rot: 0.4 })];
    const f = forest(false, []);
    expect(f.take(new THREE.Group())).toBe(false);
    expect(f.take(outer)).toBe(true);
    f.update(camera(8), null);
    const [it, ...more] = drawn(f);
    expect(more).toEqual([]);
    const spot = inner.localToWorld(new THREE.Vector3(1, 0.5, -2));
    expect(new THREE.Vector3(it.x, it.y, it.z).distanceTo(spot)).toBeLessThan(1e-4);
    expect(it.h).toBeCloseTo(1.95, 5);
    // its front points where a thing in there would, turned as much
    const front = new THREE.Vector3(Math.sin(0.4), 0, Math.cos(0.4)).transformDirection(inner.matrixWorld);
    expect(Math.sin(it.rot)).toBeCloseTo(front.x, 5);
    expect(Math.cos(it.rot)).toBeCloseTo(front.z, 5);
  });

  it('is drawn in simpler shapes the smaller it is, and not at all from very far off', () => {
    const f = forest(false, []);
    f.take(Object.assign(new THREE.Group(), { userData: { plants: [plant({ x: 60, z: 2, h: 0.5 }), plant({ x: 60, z: -2, h: 3 })] } }));
    f.update(camera(0), null);
    const tris = (h: number) => drawn(f).filter((t) => t.h === h).map(({ corners }) => corners / 3);
    expect(tris(0.5)[0]).toBeLessThan(tris(3)[0]);
    const { ends } = PLANTED.hedge.as;
    f.update(camera(60 - ends[ends.length - 1] * 0.5 - 20), null);
    expect(tris(0.5)).toEqual([]);
    expect(tris(3).length).toBe(1);
  });

  it('stays in view up to its last corner, also if it is far wider than tall', () => {
    const f = forest(false, []);
    // a row of tea, 6 m long, whose end is still in the picture
    f.take(Object.assign(new THREE.Group(), { userData: { plants: [plant({ kind: 'tea', x: 20, z: 20, h: 2 })] } }));
    const c = camera(0);
    f.update(c, null);
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    expect(view.containsPoint(new THREE.Vector3(20, 1, 20))).toBe(false);
    expect(view.containsPoint(new THREE.Vector3(20, 1, 17))).toBe(true);
    expect(drawn(f).length).toBe(1);
  });
});

it('has a place of its own in the lists for every tree, however many come and go, and none for long that nobody needs', () => {
  // far more than there's room for at first, in woods thick enough to fill the view
  const side = 220;
  const wood = Array.from({ length: side * side }, (_, i): TreeSpec => ({ ...row(5)[i % 5], x: (i % side) * 3, z: Math.floor(i / side) * 3, color: new THREE.Color(0, 0, 0) }));
  const f = forest(false, wood);
  let most = 0;
  for (let i = 0; i < 40; i++) {
    f.update(camera(100 + i * 12, 330, i * 0.9), null);
    const all = f.group.children.flatMap(meshes);
    for (const list of new Set(all.map(numbers))) {
      const parts = all.filter((m) => numbers(m) === list).flatMap((m) => { const { n, numbers: p } = m.userData.several as Several; return Array.from({ length: n }, (_, k) => [p[k * PART + 4], p[k * PART + 4] + p[k * PART + 1]]); }).sort(([a], [b]) => a - b);
      parts.slice(1).forEach(([from], k) => expect(from).toBeGreaterThanOrEqual(parts[k][1]));
      expect(parts.at(-1)?.[1] ?? 0).toBeLessThanOrEqual(list.count);
      most = Math.max(most, list.count);
    }
    const now = told(f.group.children[0]).map(({ all: [x, , z] }) => `${x} ${z}`);
    expect(new Set(now).size).toBe(now.length);
  }
  expect(most).toBeGreaterThan(8192);
  expect(most).toBeLessThan(wood.length * 4);
});

describe('making the shapes', () => {
  /** What each step of it takes, in sines and square roots: unlike the time, that's the same on every machine. 7 million of them take Safari on a Mac some 270 ms, and a phone far longer. */
  const steps: { kind: string; work: number }[] = [];
  beforeAll(() => {
    const { sin, sqrt } = Math;
    let work = 0;
    Math.sin = (x) => (work++, sin(x));
    Math.sqrt = (x) => (work++, sqrt(x));
    const f = forest(false, []);
    for (const kind of [...TREE_KINDS, ...(Object.keys(PLANTED) as (keyof typeof PLANTED)[])]) {
      const making = f.prepare([kind]);
      for (let done = false; !done; steps.push({ kind, work })) {
        work = 0;
        done = !!making.next().done;
      }
    }
    Object.assign(Math, { sin, sqrt });
  });

  it('takes no more work than a phone has time for while it loads', () => {
    const by = new Map<string, number>();
    for (const { kind, work } of steps) by.set(kind, (by.get(kind) ?? 0) + work);
    const all = [...by.values()].reduce((a, b) => a + b);
    const most = [...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([kind, work]) => `${kind} ${work}`);
    expect(all, `all shapes take ${all} sines and square roots, most of them for ${most.join(', ')}`).toBeLessThan(7.5e6);
  });

  it('goes in small steps, so that the page can answer in between', () => {
    expect(steps.filter(({ work }) => work > 260_000)).toEqual([]);
  });
});
