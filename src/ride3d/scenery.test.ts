import * as THREE from 'three/webgpu';
import { watch } from './astray';
import type { Draw } from './batches';
import { lies } from './effects';
import { nearOnly } from './far';
import { sizeOf } from './farParts';
import { Heap, type Form } from './heap';
import type { Glance } from './hidden';
import { Kit, rng } from './kit';
import type { Lists } from './lists';
import { In, readCorners, trianglesFrom } from './packed';
import { ROWS } from './pulled';
import { moves, Scenery } from './scenery';
import { finish } from './steps';
import type { Block } from './view';
import { listCard, packedShape } from './written';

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

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50_000);
/** Have the camera at `x`, looking at `to`. */
function look(x: number, to: number) {
  camera.position.set(x, 0, 0.01);
  camera.lookAt(to, 0, 0);
  camera.updateMatrixWorld();
}

function taken(...things: THREE.Object3D[]) {
  return takenBy(undefined, ...things);
}
/** `long`: how long the lists on the graphics card are */
function takenBy(long: { corners: number; triangles: number } | undefined, ...things: THREE.Object3D[]) {
  const scene = new THREE.Scene().add(...things);
  const scenery = new Scenery();
  const { card, made } = listCard();
  scenery.heap = new Heap(card, long);
  const astray = watch(finish(scenery.take(scene, [], { first: true, mirrored: true })));
  const parts = (as: 'view' | 'mirror' | 'sharp' | 'mid' | 'wide') => {
    scenery.seenBy(camera, as);
    return scenery.group.for(camera).parts;
  };
  /** how many parts of a house that is */
  const count = (all: readonly Draw[]) => all.reduce((n, d) => n + d.count * d.times, 0) / VERTICES;
  /** where each of all that stands, and its color if it has one */
  const rows = new Float32Array(made.find((b) => b.label === 'places')!.bytes.buffer);
  const places = (all: readonly Draw[]) => all.flatMap((d) => Array.from({ length: d.times }, (_, i) => rows.subarray((d.from + i) * ROWS * 4)).map((r) => ({ x: r[3], red: r[12] })));
  /** does the graphics card have the shapes of each? */
  const had = () => scenery['cells'].flatMap((c) => c.things).sort((a, b) => a.n - b.n).map((t) => !!t.form.at);
  return {
    scene,
    scenery,
    made,
    parts,
    count,
    places,
    had,
    astray,
    /** how many parts are drawn from there: before anything else, in color, and in the water */
    from(x: number, least = PIXEL, lit = least) {
      scenery.update(at(x), { view: { least, lit }, mirror: { least: 4 * least, lit } });
      const [first, color] = parts('view').map(count);
      return [first, color, count(parts('mirror')[1])];
    },
  };
}
const color = (all: number[]) => all[1];

it('draws all of a building up close, and less of it farther off, and all of it again on the way back', () => {
  const { from } = taken(house());
  expect([0, 50, 500, 5000, 0].map((x) => (look(x, x ? 0 : 1), color(from(x))))).toEqual([3, 3, 2, 1, 3]);
});

it('draws less of it in the water, and only the largest parts before anything else, if near', () => {
  const { from, parts } = taken(house());
  look(50, 0);
  expect(from(50)).toEqual([1, 3, 2]);
  const [first] = parts('view')[0];
  expect(first.slot.batch.mesh.material).toMatchObject({ colorWrite: false, polygonOffset: true });
  look(3000, 0);
  expect(from(3000)[0]).toBe(0);
});

it('never leaves out a part bigger than asked', () => {
  const { from } = taken(house());
  const small = sizeOf(new THREE.BoxGeometry(0.1, 0.1, 0.1).toNonIndexed().getAttribute('position').array);
  for (let x = 20; x < 3000; x *= 1.1) {
    look(x, 0);
    const n = color(from(x));
    if (small > x * PIXEL) expect(n).toBe(3);
  }
});

it('goes by where the building stands', () => {
  const { from } = taken(house(5000));
  look(5000, 5001);
  expect(color(from(5000))).toBe(3);
  look(0, 5000);
  expect(color(from(0))).toBe(1);
});

it('has a limit of its own for lights', () => {
  // these are: nothing lights them. Nor are they drawn first
  const { from } = taken(house(0, undefined, new THREE.MeshBasicMaterial()));
  look(500, 0);
  expect(from(500, 0.01, 0.0001)).toEqual([0, 3, 3]);
});

it('has what is drawn of a thing stay the same until there is to be more or less of it', () => {
  const { from, parts } = taken(house());
  look(0, 1);
  from(0);
  const [was] = parts('view')[1];
  from(1.5);
  expect(parts('view')[1][0]).toBe(was);
  look(5000, 0);
  from(5000);
  expect(parts('view')[1][0].count).toBeLessThan(was.count);
});

it('leaves what moves in the scene, and what is see-through, and says what moves after all', () => {
  const [stays, turns, glass, forgotten] = [house(), house(), house(0, [1], new THREE.MeshLambertMaterial({ transparent: true })), house()];
  const { scene, astray } = taken(stays, moves(turns), glass, forgotten);
  expect([stays, turns, glass, forgotten].map((o) => o.parent === scene)).toEqual([false, true, true, false]);
  expect(astray()).toEqual([]);
  turns.rotation.z = forgotten.rotation.z = 1;
  expect(astray()).toEqual([forgotten]);
});

it('has what is only there while you are near it be there just then, with all that is in it', () => {
  const [fine, plain] = [house(), house(100)];
  const roof = house(0, [1, 1]);
  const rule = { x: 0, z: 0, within: 60 };
  const { scenery, from, parts } = taken(nearOnly(fine, rule).add(roof), nearOnly(plain, { x: 0, z: 0, within: 500, from: 60 }));
  /** how many things there are, seen from there */
  const seen = (x: number) => (look(x, x > 50 ? 0 : 1000), from(x), parts('view')[1].length);
  expect([seen(0), seen(50), seen(70), seen(300), seen(600), seen(0)]).toEqual([2, 0, 0, 1, 0, 2]);
  // it may change how near that is
  rule.within = 400;
  scenery.again();
  expect(seen(300)).toBe(3);
});

it('has what is see-through come and go as well, though it stays in the scene', () => {
  const mist = nearOnly(house(0, [1], new THREE.MeshBasicMaterial({ transparent: true })), { x: 0, z: 0, within: 200 });
  const { scene, from } = taken(mist);
  expect(scene.children).toContain(mist);
  expect([100, 300, 100].map((x) => (from(x), mist.visible))).toEqual([true, false, true]);
});

it('holds on to nothing that things were made as, once the graphics card has their shapes', () => {
  const mat = new THREE.MeshLambertMaterial();
  const things = [house(20, undefined, mat), house(30, undefined, mat), Object.assign(posts(1), { material: mat })];
  const { scenery, from } = taken(new THREE.Group().add(...things));
  look(0, 1);
  from(0);
  const made = new Set<unknown>(things.flatMap((o) => [o, o.parent, o.geometry, o.matrixWorld, ...Object.values(o.geometry.attributes)]));
  const [found, seen] = [new Set<unknown>(), new Set<unknown>([scenery])];
  for (const x of seen) {
    if (made.has(x)) found.add(x);
    if (typeof x !== 'object' || !x || ArrayBuffer.isView(x)) continue;
    for (const y of x instanceof Map ? [...x.keys(), ...x.values()] : x instanceof Set ? x : Object.values(x)) seen.add(y);
  }
  expect(seen).toContain(mat);
  expect([...found]).toEqual([null].filter((x) => seen.has(x)));
});

/** `n` posts `size` m big, in one place */
function posts(size: number, n = 3) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshLambertMaterial(), n);
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new THREE.Matrix4());
  return mesh;
}

it('draws what lies on the land once the land is, but leaves anything else that shows what is behind it', () => {
  const [snow, smoke] = [lies(new THREE.MeshLambertMaterial({ transparent: true })), new THREE.MeshLambertMaterial({ transparent: true })].map((mat) => house(0, [1], mat));
  const { scene, from, parts } = taken(snow, smoke, house());
  look(20, 0);
  from(20);
  expect([snow, smoke].map((o) => o.parent === scene)).toEqual([false, true]);
  const clear = (all: readonly Draw[]) => all.map((d) => (d.slot.batch.mesh.material as THREE.Material).transparent);
  for (const as of ['view', 'mirror'] as const) {
    const [, most, last] = parts(as);
    expect([clear(most), clear(last)]).toEqual([[false], [true]]);
  }
});

it('leaves out many of the same at once, when one of them would be too small to see', () => {
  const { from } = taken(posts(1));
  look(100, 0);
  expect(color(from(100))).toBe(3);
  look(5000, 0);
  expect(color(from(5000))).toBe(0);
});

it('splits many of the same that are spread out, and draws those in view', () => {
  const [far, near] = [posts(4, 200), posts(4, 200)];
  const tint = new THREE.Color();
  for (let i = 0; i < 200; i++) {
    far.setMatrixAt(i, new THREE.Matrix4().setPosition(i * 25 - 2500, 0, 0));
    far.setColorAt(i, tint.setScalar(i / 256));
  }
  const { from, parts, places } = taken(far, near);
  // from high above, everything's in view
  camera.position.set(0, 5000, 0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  from(0);
  const tinted = () => parts('view')[1].filter((d) => (d.slot.batch.mesh.userData.pull as { tinted: boolean }).tinted);
  // everyone is there once, with their own color
  expect(tinted().length).toBeGreaterThan(5);
  expect(places(tinted()).map(({ x, red }) => [x, red * 256]).sort(([a], [b]) => a - b)).toEqual(Array.from({ length: 200 }, (_, i) => [i * 25 - 2500, i]));

  look(0, 1);
  expect(parts('view')[1].some((d) => d.times === 200)).toBe(true);
  expect(tinted().reduce((n, d) => n + d.times, 0)).toBeLessThan(115);
});

it('has parts cast a shadow only where they are big enough to show in it', () => {
  const [casts, not] = [house(), house()];
  casts.castShadow = true;
  const { scenery, parts, count } = taken(casts, not);
  look(50, 0);
  const drawn = () => (['sharp', 'mid', 'wide'] as const).map((as) => count(parts(as)[1]));
  scenery.update(at(50), { view: { least: PIXEL, lit: PIXEL }, mid: 0.3, wide: 2 });
  expect(drawn()).toEqual([3, 2, 1]);
  // once it's known how big that is, also without moving
  scenery.update(at(50), { view: { least: PIXEL, lit: PIXEL }, mid: 0.03, wide: 0.3 });
  expect(drawn()).toEqual([3, 3, 2]);
});

it('draws only what is large in the thick of the haze', () => {
  const { scenery, parts, count } = taken(posts(4));
  look(3000, 0);
  const seen = (hazeM: number) => {
    scenery.update(at(0), { view: { least: PIXEL, lit: PIXEL }, hazeM });
    scenery.update(at(3000), { view: { least: PIXEL, lit: PIXEL }, hazeM });
    return count(parts('view')[1]) > 0;
  };
  expect([seen(4000), seen(1000)]).toEqual([true, false]);
});

describe('a long ride', () => {
  /** a lumpy ball, unlike any other */
  const ball = (seed: number, size: number) => {
    const rand = rng(seed);
    const g = new THREE.SphereGeometry(size, 12, 8).deleteAttribute('uv').deleteAttribute('normal');
    const { array } = g.getAttribute('position');
    for (let i = 0; i < array.length; i++) array[i] = Math.round((array[i] + rand()) * 64) / 64;
    return g;
  };
  /** all there is to say about the corners of the triangles of what's drawn, as the graphics card finds it */
  const found = ({ slot: { at }, first, base, count, of }: Draw & { of: { form: Form } }) => {
    const { words } = of.form.layout;
    const bytes = (l: { buffer: GPUBuffer }) => (l.buffer as unknown as { bytes: Uint8Array<ArrayBuffer> }).bytes.buffer;
    const which = new (at.wide ? Uint32Array : Uint16Array)(bytes(at.triangles)).subarray(first, first + count);
    const corners = new Uint32Array(bytes(at.corners));
    return Array.from(which, (k) => corners.subarray((base + k) * words, (base + k + 1) * words).join(' '));
  };
  /** the same from what it came as */
  const wanted = ({ packed, n, layout, faces }: Form, count: number) => {
    const corners = new Uint32Array(n * layout.words);
    readCorners(new In(packed!), layout, n, corners);
    return Array.from(trianglesFrom(faces.packed!, faces.n, faces.wide).subarray(0, count), (k) => corners.subarray(k * layout.words, (k + 1) * layout.words).join(' '));
  };

  it('takes no more room than what can be seen from where it takes the most, and shows it all as it is', () => {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    // the big ones show from far off, and some of them are alike
    const alike = packedShape(ball(7, 6));
    const things = Array.from({ length: 400 }, (_, i) => {
      const o = new THREE.Mesh(i % 25 ? packedShape(ball(i, i % 5 ? 0.5 : 6)) : alike, mat);
      o.position.set(i * 50, 0, 20);
      o.userData.each = i % 5 ? 1 : 12;
      return o;
    });
    const { scenery, made, parts, from, had } = takenBy({ corners: 1 << 14, triangles: 1 << 13 }, ...things);
    const all = scenery['cells'].flatMap((c) => c.things);
    let [most, shown] = [0, 0];
    const ride = (x: number, to: number) => {
      look(x, x + to);
      from(x, 0.002);
      for (const as of ['view', 'mirror'] as const) for (const d of parts(as)[1] as (Draw & { of: { form: Form } })[]) {
        shown++;
        const say = found(d);
        // the whole of each takes long, and what's wrong is wrong all over
        if (shown % 7 === 0) expect(say).toEqual(wanted(d.of.form, d.count));
      }
      const uses = new Map<Form, number>();
      for (const { form, n } of all) uses.set(form, (uses.get(form) ?? 0) + scenery['looks'].filter((l) => l.much[n]).length);
      expect([...uses].filter(([form, n]) => form.uses !== n)).toEqual([]);
      most = Math.max(most, [...uses.values()].filter((n) => n).length);
    };
    for (let x = 0; x < 20_000; x += 40) ride(x, 100);
    const lists = made.length;
    expect(had().filter((x) => x).length).toBeLessThan(200);
    // and back again, and then elsewhere, all of a sudden
    for (let x = 20_000; x > 0; x -= 40) ride(x, -100);
    for (let i = 0; i < 40; i++) ride((i * 7919) % 20_000, 100);
    expect(shown).toBeGreaterThan(5000);
    expect(made.length).toBe(lists);
    // some of it is always wasted
    const { corners } = scenery.heap as unknown as { corners: Lists };
    const each = things[1].geometry.getAttribute('position').count * 12;
    expect(corners.all.reduce((n, l) => n + l.size, 0)).toBeLessThan(most * each * 1.2 + 2 * (1 << 14));
  });

  it('lets go of what is the furthest behind you, a little at a time, and hands it over like anything new when you come back', () => {
    const mat = new THREE.MeshLambertMaterial();
    const things = Array.from({ length: 60 }, (_, i) => {
      const o = new THREE.Mesh(packedShape(ball(i, 1)), mat);
      o.position.set(i * 150, 0, 20);
      o.userData.each = 1;
      return o;
    });
    const { scenery, parts, from, had } = takenBy({ corners: 1 << 15, triangles: 1 << 20 }, ...things);
    const cells = scenery['cells'];
    let was = had();
    let times = 0;
    for (let x = 0; x < 8000; x += 50) {
      look(x, x + 100);
      from(x, 0.004);
      parts('view');
      const now = had();
      const gone = was.flatMap((there, i) => (there && !now[i] ? [i] : []));
      if (gone.length) {
        times++;
        expect(gone.length).toBeLessThan(was.filter((there) => there).length / 2);
        expect(now.slice(0, gone.at(-1)! + 1)).not.toContain(true);
      }
      was = now;
      expect(cells.filter((c) => c.there && c.things.every((t) => !t.form.at))).toEqual([]);
    }
    expect(times).toBeGreaterThan(3);
  });
});

describe('what comes into view', () => {
  it('is what the camera looks at, also of things that stand together', () => {
    const { from, places, parts } = taken(house(-20, [5]), house(20, [5]), house(2000, [5]));
    const seen = (x: number, to: number) => (look(x, to), from(x), places(parts('view')[1]).map((p) => p.x).sort((a, b) => a - b));
    expect([seen(0, 1), seen(0, -1), seen(-60, 0)]).toEqual([[20, 2000], [-20], [-20, 20, 2000]]);
  });

  it('is handed over in a few frames when there is a lot of it, but at once if it is near', () => {
    // each is some 1.5 MB
    const things = [70, 1000, 2000, 3000, 4000].map((x) => {
      const o = new THREE.Mesh(new THREE.SphereGeometry(5, 160, 160), new THREE.MeshLambertMaterial());
      o.position.x = x;
      return o;
    });
    const { had, from, parts } = taken(...things);
    const shown = () => parts('view')[1].length;
    look(0, -1);
    from(0);
    expect(shown()).toBe(0);
    look(0, 1);
    const seen = Array.from({ length: 5 }, () => (from(0), shown()));
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[0]).toBeLessThan(5);
    expect(seen.at(-1)).toBe(5);
    expect(seen).toEqual([...seen].sort());
    expect(had()).toEqual(things.map(() => true));
  });

  it('is left out while it is hidden, but handed over for when it shows, and what is round the corner is too', () => {
    const things = [house(100, [5]), house(600, [5]), house(-300, [5])];
    const { scenery, from, parts, places, had } = taken(...things);
    const see = (to: number, hidden: number) => {
      scenery.glance = { version: hidden, glance: { hides: (b: Block) => b.x - b.hx > hidden } as Glance };
      look(0, to);
      from(0);
      return places(parts('view')[1]).map((p) => p.x);
    };
    expect(had()).toEqual([false, false, false]);
    for (let i = 0; i < 4; i++) expect(see(1, 300)).toEqual([100]);
    expect(had()).toEqual([true, true, true]);
    expect(see(1, 1000)).toEqual([100, 600]);
    expect(see(-1, 1000)).toEqual([-300]);
  });

  it('is left out thing by thing when only some of what stands together is hidden', () => {
    const { scenery, from, parts, places } = taken(house(20, [5]), house(60, [5]));
    scenery.glance = { version: 1, glance: { hides: (b: Block) => b.x - b.hx > 40 } as Glance };
    look(0, 1);
    from(0);
    expect(places(parts('view')[1]).map((p) => p.x)).toEqual([20]);
    // nobody has looked at what the sun sees
    expect(places(parts('sharp')[1])).toEqual([]);
  });

  /** what three.js is to be shown with the next picture, though there may be nothing of it to draw */
  const coming = (scenery: Scenery, as: 'view' | 'mirror' | 'mid') => (scenery.seenBy(camera, as), scenery.group.for(camera).coming.splice(0));

  it('is shown to three.js beforehand: one of each kind that shares a shader first, the nearest before others, and then all', () => {
    const [a, b, like] = [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial({ alphaTest: 0.5 }), new THREE.MeshLambertMaterial({ color: 'red' })];
    const { scene, scenery } = taken(house(100, [1], a), house(200, [1], like), house(5000, [1], b));
    look(0, -1);
    scenery.startRehearsing(at(0));
    const seen = { view: [] as THREE.Material[], mirror: [] as THREE.Material[] };
    const next = (as: 'view' | 'mirror') => {
      const some = coming(scenery, as);
      expect(some.length).toBeLessThanOrEqual(1);
      seen[as].push(...some.map((x) => x.mesh.material as THREE.Material));
    };
    while (scenery.rehearsing) {
      scenery.rehearse(scene);
      next('view');
      next('mirror');
    }
    // one more kind is what's drawn before anything else
    expect(seen.view).toHaveLength(3);
    for (let i = 0; i < 5; i++) (next('view'), next('mirror'));
    expect(seen.view.filter((m) => m.colorWrite)).toEqual([a, b, like]);
    expect(seen.mirror).toEqual([a, b, like]);
  });

  it('is shown to it as what stands in the way, too, long before it does', () => {
    const open = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const { scenery } = taken(...[100, 5000].flatMap((x) => [house(x, [30]), house(x, [30], open)]));
    look(0, 1);
    scenery.startRehearsing(at(0));
    const by = new THREE.PerspectiveCamera();
    const shown = () => (scenery.standing(camera, by), scenery.blocks.for(by).coming.splice(0));
    // all that matters of them is which of their sides there are
    expect(shown().map((b) => (b.mesh.material as THREE.Material).side)).toEqual([THREE.FrontSide, THREE.DoubleSide]);
    expect(shown()).toEqual([]);
  });

  it('is shown to it all together before you set off, with what else there is', () => {
    const { scene, scenery } = taken(house(100, [1], new THREE.MeshLambertMaterial()), house(5000, [1], new THREE.MeshBasicMaterial()));
    const flock = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ transparent: true }), 5000);
    look(0, -1);
    scenery.startRehearsing(at(0), [new THREE.Group().add(flock)]);
    const before = scene.children.length;
    scenery.rehearse(scene, true);
    const guests = scene.children.slice(before) as THREE.InstancedMesh[];
    expect(guests).toHaveLength(1);
    for (const as of ['view', 'mirror'] as const) {
      expect(coming(scenery, as).length).toBeGreaterThan(1);
      expect(guests[0].visible).toBe(true);
    }
    // a whole flock's places would take a lot of memory
    expect(guests[0].instanceMatrix.count).toBe(1);
    scenery.rehearse(scene, true);
    expect(scene.children).toHaveLength(before);
    expect(scenery.rehearsing).toBe(false);
  });

  it('has three.js shown what is still being built as soon as there is one of a kind', () => {
    const { scenery } = taken();
    const own = house();
    own.castShadow = true;
    scenery.expect(own);
    const n = scenery.expected;
    scenery.expect(house(0, [3], new THREE.MeshLambertMaterial({ color: 'red' })));
    expect(scenery.expected).toBe(n);
    scenery.introduceNext(8);
    expect(scenery.expected).toBe(0);
    expect((['view', 'mirror', 'mid'] as const).map((as) => coming(scenery, as).length > 0)).toEqual([true, true, true]);
  });

  /** the next frame, seen from the same place */
  const onward = (scenery: Scenery) => scenery.update(at(0), { view: { least: PIXEL, lit: PIXEL }, mirror: { least: PIXEL, lit: PIXEL } });

  it('is shown to it a few at a time, now and then, or many while nobody sees them', () => {
    const { scene, scenery } = taken(...Array.from({ length: 100 }, (_, i) => house(100 + i, [1], new THREE.MeshLambertMaterial({ color: i }))));
    look(0, -1);
    scenery.startRehearsing(at(0));
    while (scenery.rehearsing) (scenery.rehearse(scene, true), coming(scenery, 'view'), coming(scenery, 'mirror'));
    const next = (unseen: boolean) => {
      onward(scenery);
      scenery.rehearse(scene, false, unseen);
      return [coming(scenery, 'view'), coming(scenery, 'mirror')].map((all) => all.length);
    };
    const [seen, unseen] = [false, true].map((x) => Array.from({ length: 16 }, () => next(x)));
    expect(seen.filter(([n]) => n)).toEqual([[8, 8], [8, 8]]);
    expect(unseen.slice(0, 3)).toEqual([[40, 40], [40, 40], [3, 3]]);
    expect(scenery.introducing).toBe(false);
  });

  /** a sign with a picture that goes by where it is */
  const signAt = (x: number, comesAndGoes = false) => {
    const map = Object.assign(new THREE.Texture(), { name: `${x}`, userData: { comesAndGoes } });
    return { map, sign: house(x, [1], new THREE.MeshLambertMaterial({ map })) };
  };

  it('is shown to it only once its picture is painted, as three.js would have that done there and then', () => {
    const [near, far] = [100, 5000].map((x) => signAt(x));
    const { scene, scenery, from } = taken(near.sign, far.sign);
    look(0, -1);
    from(0);
    scenery.startRehearsing(at(0));
    const seen: THREE.Material[] = [];
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) (scenery.rehearse(scene, false, true), seen.push(...coming(scenery, 'view').map((b) => b.mesh.material as THREE.Material)));
    };
    frames(20);
    expect(scenery.introducing).toBe(false);
    expect(seen).toContain(near.sign.material);
    expect(seen).not.toContain(far.sign.material);
    const renderer = { initTexture() {} };
    while (scenery.paintAhead(renderer, 500));
    frames(20);
    expect(seen).not.toContain(far.sign.material);
    while (scenery.paintAhead(renderer, 500, Infinity));
    frames(1);
    expect(seen).toContain(far.sign.material);
  });

  it('has those pictures that come and go painted only when you are near, each time, and the others from however far off', () => {
    const signs = [signAt(200, true), signAt(3000, true), signAt(4000)];
    const { scenery, from } = taken(...signs.map((s) => s.sign));
    const sent: string[] = [];
    const paint = (x: number) => {
      from(x);
      while (scenery.paintAhead({ initTexture: (t: THREE.Texture) => void sent.push(t.name) }, 500, Infinity));
      return sent.splice(0);
    };
    expect(paint(0)).toEqual(['200', '4000']);
    expect(paint(0)).toEqual([]);
    expect(paint(2700)).toEqual(['3000']);
    // the graphics card is told to forget it
    signs[0].map.dispose();
    expect(paint(2700)).toEqual([]);
    expect(paint(0)).toEqual(['200']);
  });

  it('has its pictures painted as you come near, the nearest first, each once', () => {
    const signs = [300, 100, 900].map((x) => signAt(x).sign);
    const { scenery, from } = taken(...signs);
    from(0);
    const sent: string[] = [];
    const renderer = { initTexture: (t: THREE.Texture) => void sent.push(t.name) };
    // painting it, and handing it over, each take a while
    scenery.paintAhead(renderer, 500);
    expect(sent).toEqual([]);
    scenery.paintAhead(renderer, 500);
    expect(sent).toEqual(['100']);
    while (scenery.paintAhead(renderer, 500));
    expect(sent).toEqual(['100', '300']);
    from(700);
    while (scenery.paintAhead(renderer, 500));
    expect(sent).toEqual(['100', '300', '900']);
  });
});
