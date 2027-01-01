import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeOf } from '../game/world/trip';
import { aside, Astray, chapter, ready, Reading, readyInSteps, Writing, type Book } from './book';
import { Kit } from './kit';
import { Sheet } from './packed';
import { pretend } from './pretend';
import { finish, type Steps } from './steps';
import { Sweep, type Place } from './sweep';
import { World } from './world';

/** a book with one chapter: what's done in it is written down, and then it can be read */
function oneChapter() {
  let written: Writing | undefined;
  const open = (page: Writing | Reading): Book => ({
    *open() {
      return page;
    },
  });
  function* steps<T>(make: () => T): Steps<T> {
    yield;
    return make();
  }
  return {
    write: <T>(make: () => T) => finish(chapter(open((written = new Writing())), 'one', steps(make))),
    read: <T>(make: () => T) => finish(chapter(open(new Reading('one', written!.bytes)), 'one', steps(make))),
  };
}
/** written down, and read again: nobody works it out then */
function kept<T>(x: T): T {
  const { write, read } = oneChapter();
  write(() => ready('it', () => x));
  return read(() => ready('it', () => expect.fail('it was worked out again')));
}

describe('what is written down', () => {
  it('is read as it was', () => {
    const plain = { yes: true, no: null, text: 'ä "b"', n: -1.5, tiny: 1e-9, all: [1, 2.5, -3, 4e9, 5], few: [1, 'two', { three: 3 }], lists: [[1], [], [2, 3], [4], [5, 6, 7]], names: ['oak', 'elm', 'oak', 'oak', 'elm'] };
    expect(kept(plain)).toEqual(plain);
    expect(kept([NaN, Infinity, -Infinity])).toEqual([NaN, Infinity, -Infinity]);
    expect(kept(undefined)).toBeUndefined();
    for (const list of [new Float32Array([0.1, 7, -3]), new Uint16Array([1, 65_535]), new Int8Array([-1, 2]), new Uint32Array([4e9])]) expect(kept(list)).toEqual(list);
    const heights = new Sheet(3, new Float32Array([1, 1.25, 1.5, 2, 2.25, 2.5]));
    expect(kept(heights)).toEqual(heights);
  });

  it('may be many things of a kind, some of which have what others do not', () => {
    const trees = Array.from({ length: 40 }, (_, i) => ({ kind: i % 3 ? 'oak' : 'elm', x: i / 8, at: [i, i * 2], color: new THREE.Color(i % 2 ? 'red' : '#123456'), ...(i % 4 ? {} : { snow: 0.5 }), side: i % 2 ? 1 : -1 }));
    const read = kept(trees);
    expect(read).toEqual(trees);
    // none has the color of another, which could be changed
    expect(read[1].color).not.toBe(read[3].color);
    expect('snow' in read[1]).toBe(false);
  });

  it('may be a shape, to 2 mm, which knows how large it is before anyone has looked at it', () => {
    const ball = new THREE.SphereGeometry(5, 24, 16).translate(100, 3, -40);
    const { g } = kept({ g: ball });
    const [p, q] = [ball, g].map((s) => s.getAttribute('position'));
    expect(g.boundingSphere!.center.distanceTo(new THREE.Vector3(100, 3, -40))).toBeLessThan(0.01);
    expect(g.boundingSphere!.radius).toBeGreaterThanOrEqual(5);
    expect(g.boundingSphere!.radius).toBeLessThan(5.05);
    const at = (a: typeof p, index: THREE.BufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, index.getX(i));
    expect(g.index!.count).toBe(ball.index!.count);
    for (let i = 0; i < g.index!.count; i++) expect(at(q, g.index!, i).distanceTo(at(p, ball.index!, i))).toBeLessThan(0.002);
  });

  it('is only what can be read again', () => {
    const { write } = oneChapter();
    expect(() => write(() => ready('it', () => new Map([[1, 2]])))).toThrow("can't keep a Map");
    expect(() => write(() => ready('it', () => () => 1))).toThrow("can't keep function");
  });
});

describe('a chapter', () => {
  it('is read in the order it was written in, also where it takes several steps', () => {
    function* both(): Steps<string> {
      const a = ready('a', () => 'first');
      const b = yield* readyInSteps('b', function* () {
        yield;
        // what's worked out for something else is part of that
        return ready('inner', () => 'second');
      });
      return `${a}, ${b}`;
    }
    const page = new Writing();
    const book = (p: Writing | Reading): Book => ({
      *open() {
        return p;
      },
    });
    expect(finish(chapter(book(page), 'one', both()))).toBe('first, second');
    expect(finish(chapter(book(new Reading('one', page.bytes)), 'one', both()))).toBe('first, second');
  });

  it('is no use to a device that has built something else so far, and says so', () => {
    const { write, read } = oneChapter();
    write(() => [ready('house', () => 1), ready('tree', () => 2)]);
    expect(() => read(() => [ready('house', () => 1), ready('rock', () => 2)])).toThrow(Astray);
    // or leaves something out, or has more
    expect(() => read(() => ready('house', () => 1))).toThrow(Astray);
    expect(() => read(() => ['house', 'tree', 'rock'].map((what) => ready(what, () => 1)))).toThrow(Astray);
    // what's kept from one scene to the next is only made in one of them
    expect(read(() => [ready('house', () => 1), aside(() => ready('kept', () => 5)), ready('tree', () => 2)])).toEqual([1, 5, 2]);
  });

  it('that is not there is worked out', () => {
    function* steps(): Steps<number> {
      return ready('it', () => 7);
    }
    const none: Book = {
      *open() {
        return undefined;
      },
    };
    expect(finish(chapter(none, 'one', steps()))).toBe(7);
    expect(finish(chapter(undefined, 'one', steps()))).toBe(7);
  });
});

it('is what kits and sweeps have built: when it is read, they put nothing together', () => {
  const mat = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const build = (box: THREE.BufferGeometry) => {
    const kit = new Kit();
    kit.add(box, 'red', { x: 3 });
    kit.add(box, 'blue', { y: 8, sx: 2 });
    const sweep = new Sweep({ at: (s) => ({ x: s, y: 0, z: 0, dx: 1, dz: 0 }) });
    sweep.carry(0, 20, [[-1, 0], [1, 0]], ['#808080']);
    return [kit.build(mat())!, sweep.build(mat())!];
  };
  const { write, read } = oneChapter();
  const box = new THREE.BoxGeometry(1, 2, 1);
  const was = write(() => build(box));
  const nothing = new Proxy(box, { get: () => expect.fail('it was put together again') });
  const is = read(() => build(nothing));
  /** each corner of each triangle: where it is, and its color */
  const corners = ({ geometry: g }: THREE.Mesh) => Array.from(g.index!.array, (i) => [...['position', 'color'].flatMap((name) => new THREE.Vector4().fromBufferAttribute(g.getAttribute(name) as THREE.BufferAttribute, i).toArray().slice(0, 3))]);
  for (const [i, mesh] of is.entries()) {
    expect(corners(mesh)).toEqual(corners(was[i]));
    expect(mesh.userData).toEqual(was[i].userData);
  }
  // one of them has a part more
  expect(() => read(() => (new Kit().add(box, 'red'), build(nothing)))).not.toThrow();
  expect(() =>
    read(() => {
      const kit = new Kit();
      kit.add(box, 'red');
      return kit.build(mat());
    }),
  ).toThrow(Astray);
});

it('has nobody make a shape for a kit, or work out where the corners of a face are, when that is in there', () =>
  pretend(async () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const build = (asked: () => void) => {
      const kit = new Kit();
      const box = (w: number) => () => (asked(), new THREE.BoxGeometry(w, 1, 1));
      kit.add(box(1), 'red');
      kit.cover('stone', box(2), 'blue');
      // it turns out that there's none of that: it counts all the same, as that isn't known when it's read
      kit.cover('leaves', () => (asked(), null), 'green');
      const sweep = new Sweep({ at: (s) => ({ x: s, y: 0, z: 0, dx: 1, dz: 0 }) });
      const corners = () => (asked(), [[0, 0], [1, 0], [0, 1], [1, 1]].map(([s, l]) => sweep.point(s, l, 0)) as [Place, Place, Place, Place]);
      sweep.shaded(corners, 'white', [1, 1, 0.5, 0.5]);
      return [kit.build(mat)!, sweep.build(mat)!].map((m) => [m, ...m.children].map((o) => (o as THREE.Mesh).geometry.index!.count));
    };
    const { write, read } = oneChapter();
    const asked = vi.fn();
    const was = write(() => build(asked));
    expect(asked).toHaveBeenCalledTimes(4);
    expect(was).toEqual([[36, 36], [6]]);
    expect(read(() => build(() => expect.fail('it was worked out again')))).toEqual(was);
  }));

it('is a whole road and all that stands along it, the same when read as when worked out', () =>
  pretend(async (canvas) => {
    const pages = new Map<string, Writing>();
    const write: Book = {
      *open(name) {
        const page = new Writing();
        pages.set(name, page);
        return page;
      },
    };
    const read: Book = {
      *open(name) {
        return new Reading(name, pages.get(name)!.bytes);
      },
    };
    const build = async (book: Book) => {
      const world = new World(canvas, routeOf({ routeId: 'rolling' }), { theme: 'dusk', look: lookOf(defaultCosmetics(), 1), quality: 'medium', book });
      await world.start();
      finish(world.build());
      const all = world.scenery['cells'].flatMap((c) => c.things).map(({ form, times, levels, whole }) => [form.layout.key, form.faces.n, times, levels?.length, whole].join());
      world.dispose();
      return all;
    };
    const was = await build(write);
    expect(was.length).toBeGreaterThan(300);
    expect(await build(read)).toEqual(was);
  }));
