/**
 * Draws all the people (weeble.ts) of a world. Every group of them used to be drawn on its own, a body, a head, hair and hats
 * at a time, and again for the shadows and the reflections. Now those near enough for you to see their faces are one draw,
 * the others, in a simpler shape, are another, those only a few pixels tall one more, and so is each kind of outfit, in its
 * fine and its simple cut.
 * Reflections make do with the simpler shapes, and shadows, but for the nearest, with hardly any shape at all.
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lively } from './effects';
import { NECK, reach, slice } from './egg';
import { endFor, type Ends } from './farParts';
import { Kit, ROCK } from './kit';
import { outfit, type Outfit } from './outfits';
import type { Steps } from './steps';
import { extend } from './shaders';
import { welded } from './slim';
import { attribute, positionLocal, select, vec3 } from './tsl';
import { fineShadow, type Shade } from './sunShadow';
import { View } from './view';
import { COLORS, type Weebles } from './weeble';

/** those who look taller than this have a face (pixels) */
const FACE_PX = 38;
/** and those who look smaller than this are little more than a few spots of color */
const TINY_PX = 16;
/** the shadow of what someone wears or carries shows this far from the camera (m) */
const OUTFIT_SHADOW_M = 45;
/** the longest shadow anyone casts (m) */
const SHADOW_M = 8;
/** whose shadow is nearer than this shows their arms and hat, where there's no sharp picture of it that says how near (m) */
const CLOSE_M = 18;
/** nobody casts a shadow, or shows in the water, who's out of view and further than this (m) */
const BEHIND_M = 60;
/** room round someone's feet for the rest of them (m) */
const ROOM_M = 2;

/** all the way round, with as many sides as clothes in their simple cut have, so nothing comes through those (rougher.ts), and a shape of eight triangles */
const ROUND: [number, number] = [0, Math.PI * 2];
const SIDES = 7;
const EIGHT = new THREE.OctahedronGeometry(0.5, 0);

/** Shapes one unit tall, on y = 0 and facing +z. What's white takes each person's own color; the rest is tinted by it. */
const PARTS = {
  near: [
    (k: Kit) => {
      k.add(slice(0, 0.2, 3), '#5b5f70');
      k.add(slice(0.2, NECK, 3), '#ffffff');
      // arms by their sides
      for (const s of [-1, 1]) k.add(ROCK, '#e4e4e4', { x: s * (reach(0.4) + 0.01), y: 0.4, z: 0.04, rz: s * 0.25, sx: 0.09, sy: 0.25, sz: 0.12 });
    },
    (k: Kit) => {
      k.add(slice(NECK, 1, 5), '#ffffff');
      for (const s of [-1, 1]) {
        face(k, '#17141c', s * 0.075, 0.745, 0.046, 0.075, 0.035);
        face(k, '#ffa896', s * 0.13, 0.67, 0.055, 0.036, 0.03);
      }
      face(k, '#f2c4b0', 0, 0.7, 0.04, 0.038, 0.05);
      const smile = new THREE.TorusGeometry(0.048, 0.008, 3, 6, Math.PI * 0.8).rotateZ(Math.PI * 1.1);
      k.add(smile, '#5a2a2a', { y: 0.675, z: reach(0.64) + 0.004 });
    },
    // tipped back, off the forehead
    (k: Kit) => k.add(slice(0.76, 1, 4, 1.13).translate(0, -0.76, 0), '#ffffff', { y: 0.795, z: -0.01, rx: -0.2, sy: 1.1 }),
    (k: Kit) => {
      k.add(slice(0.8, 1, 4, 1.3).translate(0, -0.8, 0), '#ffffff', { y: 0.845, z: -0.008, rx: -0.14, sy: 1.16 });
      k.add(new THREE.IcosahedronGeometry(0.5, 1), '#f4efe6', { y: 1.09, z: -0.07, sx: 0.11, sy: 0.11, sz: 0.11 });
    },
  ],
  far: [
    (k: Kit) => {
      k.add(slice(0, 0.2, 2, 1.03, ROUND, SIDES), '#5b5f70');
      k.add(slice(0.2, NECK, 2, 1.03, ROUND, SIDES), '#ffffff');
      for (const s of [-1, 1]) k.add(EIGHT, '#e4e4e4', { x: s * (reach(0.4) + 0.01), y: 0.4, z: 0.04, rz: s * 0.25, sx: 0.1, sy: 0.27, sz: 0.13 });
    },
    (k: Kit) => {
      k.add(slice(NECK, 0.97, 2, 1.03, ROUND, SIDES), '#ffffff');
      for (const s of [-1, 1]) face(k, '#17141c', s * 0.075, 0.745, 0.05, 0.08, 0.05, EIGHT);
    },
    (k: Kit) => k.add(slice(0.76, 1, 3, 1.16, ROUND, SIDES).translate(0, -0.76, 0), '#ffffff', { y: 0.795, z: -0.01, rx: -0.2, sy: 1.1 }),
    (k: Kit) => {
      k.add(slice(0.8, 1, 3, 1.33, ROUND, SIDES).translate(0, -0.8, 0), '#ffffff', { y: 0.845, z: -0.008, rx: -0.14, sy: 1.16 });
      k.add(EIGHT, '#f4efe6', { y: 1.09, z: -0.07, sx: 0.12, sy: 0.12, sz: 0.12 });
    },
  ],
  tiny: [
    (k: Kit) => {
      k.add(slice(0, 0.2, 1, 1.05, ROUND, SIDES), '#5b5f70');
      k.add(slice(0.2, NECK, 1, 1.05, ROUND, SIDES), '#ffffff');
    },
    (k: Kit) => k.add(slice(NECK, 0.96, 2, 1.04, ROUND, SIDES), '#ffffff'),
    (k: Kit) => k.add(slice(0.76, 1, 2, 1.2, ROUND, SIDES).translate(0, -0.76, 0), '#ffffff', { y: 0.795, z: -0.01, rx: -0.2, sy: 1.1 }),
    (k: Kit) => k.add(slice(0.8, 1, 2, 1.42, ROUND, SIDES).translate(0, -0.8, 0), '#ffffff', { y: 0.85, z: -0.008, rx: -0.14, sy: 1.25 }),
  ],
};

/** Who's looking: you, the water, or the sun, for one of its pictures (sunShadow.ts). */
export type Seer = 'view' | 'mirror' | Shade;

/** something small on the front of the face */
function face(k: Kit, color: string, x: number, y: number, sx: number, sy: number, sz: number, of = ROCK) {
  k.add(of, color, { x, y, z: Math.sqrt(reach(y) ** 2 - x * x), sx, sy, sz });
}

/** One of those shapes, with which color each corner takes. */
export function shapeOf(detail: keyof typeof PARTS) {
  const parts = PARTS[detail].map((paint, which) => {
    const k = new Kit();
    paint(k);
    const g = k.build(new THREE.Material())!.geometry;
    return g.setAttribute('takes', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(which), 1));
  });
  return mergeGeometries(parts);
}

/** someone's four colors, in three times four numbers: with one attribute more, three.js would write a shader for each number of people (Instance.js) */
const WEARS = ['a', 'b', 'c'].map((n) => `person_${n}`);

/** Color each of them, and leave the hat off who hasn't one. */
const dressed = <M extends THREE.Material>(mat: M) => extend(mat, 'person', { tinted: takenColor, placed: hatOff });
const takes = attribute('takes', 'float');
const [a, b, c] = WEARS.map((n) => attribute(n, 'vec4'));
const [shirt, skin, hair, hat] = [a.xyz, vec3(a.w, b.xy), vec3(b.zw, c.x), c.yzw];
const takenColor = select(takes.lessThan(0.5), shirt, select(takes.lessThan(1.5), skin, select(takes.lessThan(2.5), hair, hat)));
const hatOff = select(takes.greaterThan(2.5).and(hat.x.lessThan(0)), vec3(0), positionLocal);
/** Clothes can be in the color of a hat that isn't on the head, and parts of them in a color of their own. */
const tailored = <M extends THREE.Material>(mat: M) => extend(mat, 'clothes', { tinted: wornColor });
const wornColor = select(takes.lessThan(0.5), shirt, select(takes.lessThan(1.5), skin, select(takes.lessThan(3.5), vec3(hat.x.abs(), hat.y, hat.z), vec3(1))));

/** Some of the people, drawn at once: `order` is who. */
class Draw {
  readonly mesh: THREE.InstancedMesh;
  private order: Int32Array;
  /** all of someone's colors lie together, as a shape can only have so many buffers */
  private colors?: THREE.InstancedInterleavedBuffer;
  n = 0;
  private changed = true;

  constructor(
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    room: number,
    colored: boolean,
    private people: { at: Float32Array; colors: Float32Array },
  ) {
    geometry = welded(geometry, false);
    this.mesh = new THREE.InstancedMesh(geometry, mat, room);
    this.order = new Int32Array(room).fill(-1);
    // they're all over the place: crowd.update() has seen to who's in view
    this.mesh.frustumCulled = false;
    if (!colored) return;
    const all = (this.colors = new THREE.InstancedInterleavedBuffer(new Float32Array(room * COLORS * 3), COLORS * 3));
    WEARS.forEach((name, k) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(all, 4, k * 4)));
  }

  start() {
    this.n = 0;
    this.changed = false;
  }

  add(person: number) {
    const { order, n } = this;
    if (order[n] !== person) [order[n], this.changed] = [person, true];
    this.n++;
    const { at } = this.people;
    const to = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0, a = person * 16, b = n * 16; i < 16; i++) to[b + i] = at[a + i];
  }

  /** Send what's new to the graphics card. */
  done() {
    if (!this.n) return;
    send(this.mesh.instanceMatrix, this.n, 16);
    if (!this.changed || !this.colors) return;
    const { colors } = this.people;
    const each = COLORS * 3;
    for (let i = 0; i < this.n; i++) for (let c = 0; c < each; c++) this.colors.array[i * each + c] = colors[this.order[i] * each + c];
    send(this.colors, this.n, each);
  }
}

function send(a: THREE.InstancedBufferAttribute | THREE.InterleavedBuffer, n: number, each: number) {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * each);
  a.needsUpdate = true;
}

/** One kind of them, in one cut, on whoever has it on: those in view come first. */
interface Clothes {
  draw: Draw;
  ends: Ends;
  inView: number;
  /** how far off the nearest of them is, as often as they're tall */
  nearest: number;
}

export class Crowd {
  readonly group = new THREE.Group();
  private groups: { weebles: Weebles; from: number }[] = [];
  private total = 0;
  private near?: Draw;
  private far?: Draw;
  private tiny?: Draw;
  /** how many of those are in view: they come first */
  private farInView = 0;
  private tinyInView = 0;
  /** whose shadows are near, and the others, of whom those the middle picture reaches come first */
  private close?: Draw;
  private shade?: Draw;
  private shadeMid = 0;
  /** each kind of clothes, for those who are near and for the others, whose simple cut is also what shows in the water and casts shadows */
  private outfits: { fine: Clothes; rough: Clothes }[] = [];
  /** which outfit each person wears, or -1 */
  private worn = new Int8Array(0);
  private all = { at: new Float32Array(0), colors: new Float32Array(0) };
  private view = new View();
  /** 0 not there, 1 out of view, 2 in view, 3 in view and near; and 4 more if they look tiny */
  private how = new Uint8Array(0);
  /** the last picture of shadows theirs reaches: 0 none, 1 near, 2 the middle one, 3 the widest */
  private casts = new Uint8Array(0);
  /** how many of each there are for whoever's looking */
  private counts: { mesh: THREE.InstancedMesh; n: (by: Seer) => number }[] = [];

  /** `camera` is the one you see them through, and `seer` says whose any other is */
  constructor(private camera: THREE.PerspectiveCamera, private seer: (camera: THREE.Camera) => Seer) {}

  /** Take in the people in `o`. */
  take(o: THREE.Object3D) {
    o.traverse((x) => {
      const weebles = x.userData.weebles as Weebles | undefined;
      if (!weebles) return;
      this.groups.push({ weebles, from: this.total });
      this.total += weebles.at.length / 16;
    });
  }

  /** Get ready to draw them, once they're all here. */
  *build(shadows: boolean): Steps {
    const { total, groups } = this;
    if (!total) return;
    this.all = { at: new Float32Array(total * 16), colors: new Float32Array(total * COLORS * 3) };
    this.how = new Uint8Array(total);
    this.casts = new Uint8Array(total);
    this.worn = new Int8Array(total).fill(-1);
    const kinds: Outfit[] = [];
    for (const { weebles, from } of groups) {
      this.all.colors.set(weebles.colors, from * COLORS * 3);
      weebles.wears.forEach((o, i) => {
        if (!o) return;
        if (!kinds.includes(o)) kinds.push(o);
        this.worn[from + i] = kinds.indexOf(o);
      });
    }
    const mat = lively(dressed(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const near = (this.near = new Draw(shapeOf('near'), mat, total, true, this.all));
    yield;
    const far = (this.far = new Draw(shapeOf('far'), mat, total, true, this.all));
    const tiny = (this.tiny = new Draw(shapeOf('tiny'), mat, total, true, this.all));
    yield;
    // three.js asks this last before it draws them, as the sun's pictures are drawn in the middle of yours
    const counted = ({ mesh }: Draw, n: (by: Seer) => number) => {
      this.counts.push({ mesh, n });
      mesh.onBeforeRender = (_r, _s, by) => void (mesh.count = n(this.seer(by)));
    };
    const seen = (d: Draw, inView: () => number) => counted(d, (by) => (by === 'view' ? inView() : by === 'mirror' ? d.n : 0));
    // the water sees them all as if from far off
    counted(near, (by) => (by === 'view' ? near.n : 0));
    seen(far, () => this.farInView);
    seen(tiny, () => this.tinyInView);
    const casting: Draw[] = [];
    if (shadows) {
      const close = (this.close = new Draw(shapeOf('far'), mat, total, true, this.all));
      const shade = (this.shade = new Draw(slice(0, 1, 4, 1.02, ROUND, 7), new THREE.MeshLambertMaterial(), total, false, this.all));
      const sun = (by: Seer) => by !== 'view' && by !== 'mirror';
      counted(close, (by) => (sun(by) ? close.n : 0));
      counted(shade, (by) => (by === 'mid' ? this.shadeMid : by === 'wide' ? shade.n : 0));
      casting.push(close, shade);
      for (const { mesh } of casting) mesh.castShadow = true;
    }
    const plain = lively(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const inTheirs = lively(tailored(new THREE.MeshLambertMaterial({ vertexColors: true })));
    for (const [k, o] of kinds.entries()) {
      yield;
      const wearers = this.worn.filter((w) => w === k).length;
      const [fine, rough] = [false, true].map((simply): Clothes => {
        const { geometry, ends, own } = outfit(o, simply);
        return { draw: new Draw(geometry, own ? inTheirs : plain, wearers, own, this.all), ends, inView: 0, nearest: Infinity };
      });
      const casts = (by: Seer) => by === 'sharp' || (by === 'mid' && rough.nearest < OUTFIT_SHADOW_M);
      counted(fine.draw, (by) => (by === 'view' ? fine.inView : 0));
      counted(rough.draw, (by) => (by === 'view' ? rough.inView : by === 'mirror' || casts(by) ? rough.draw.n : 0));
      if (shadows) fineShadow(rough.draw.mesh);
      this.outfits.push({ fine, rough });
    }
    this.group.add(...[near, far, tiny, ...casting, ...this.outfits.flatMap((o) => [o.fine.draw, o.rough.draw])].map((d) => d.mesh));
  }

  /** Before three.js looks for what's to be drawn in a picture: leave out those of whom there's nobody in it. */
  seenBy(as: Seer) {
    for (const { mesh, n } of this.counts) mesh.visible = n(as) > 0;
  }

  /** Before each frame, with the camera in its place. `pixel` is how big something 1 m away has to be to cover one, and `reach` how far from the camera each picture of the shadows goes (m). */
  update(pixel: number, reach: Partial<Record<Shade, number>> = {}) {
    const { near, far, tiny, close, shade, camera, how, casts, worn, view, outfits, all } = this;
    if (!near || !far || !tiny) return;
    const { sharp = CLOSE_M, mid = Infinity, wide = Infinity } = reach;
    camera.updateMatrixWorld();
    view.look(camera);
    const { x, y, z } = camera.position;
    camera.getWorldDirection(AHEAD);
    for (const d of [near, far, tiny, close, shade]) d?.start();
    for (const { fine, rough } of outfits)
      for (const o of [fine, rough]) {
        o.draw.start();
        o.nearest = Infinity;
      }
    how.fill(0);
    casts.fill(0);
    for (const { weebles, from } of this.groups) {
      if (!shown(weebles.group)) continue;
      const { at } = all;
      at.set(weebles.at, from * 16);
      for (let i = from; i < from + weebles.count; i++) {
        const a = i * 16;
        const tall = long(at[a], at[a + 1], at[a + 2]);
        if (!tall) continue;
        const dx = at[a + 12] - x;
        const dy = at[a + 13] - y;
        const dz = at[a + 14] - z;
        const away = long(dx, dy, dz);
        const seen = view.holds(at[a + 12], at[a + 13], at[a + 14], ROOM_M);
        if (!seen && away > BEHIND_M) continue;
        how[i] = (!seen ? 1 : tall > away * pixel * FACE_PX ? 3 : 2) + (tall < away * pixel * TINY_PX ? 4 : 0);
        const ahead = dx * AHEAD.x + dy * AHEAD.y + dz * AHEAD.z - SHADOW_M;
        if (ahead > -2 * SHADOW_M) casts[i] = ahead < sharp ? 1 : ahead < mid ? 2 : ahead < wide ? 3 : 0;
        const k = worn[i];
        if (k < 0) continue;
        const { fine, rough } = outfits[k];
        rough.nearest = Math.min(rough.nearest, away / tall);
        if (how[i] === 3) fine.nearest = Math.min(fine.nearest, away / tall);
      }
    }
    // those in view come first, so that drawing only them is a matter of stopping early
    for (let i = 0; i < how.length; i++) {
      const at = how[i] & 3;
      if (at === 3) near.add(i);
      if (at === 2) (how[i] > 3 ? tiny : far).add(i);
      if (at >= 2 && worn[i] >= 0) outfits[worn[i]][at === 3 ? 'fine' : 'rough'].draw.add(i);
      if (casts[i] === 1) close?.add(i);
      if (casts[i] === 2) shade?.add(i);
    }
    this.farInView = far.n;
    this.tinyInView = tiny.n;
    this.shadeMid = shade?.n ?? 0;
    for (const { fine, rough } of outfits) for (const o of [fine, rough]) o.inView = o.draw.n;
    for (let i = 0; i < how.length; i++) {
      const at = how[i] & 3;
      if (at === 3 || at === 1) (how[i] > 3 ? tiny : far).add(i);
      if ((at === 3 || at === 1) && worn[i] >= 0) outfits[worn[i]].rough.draw.add(i);
      if (casts[i] === 3) shade?.add(i);
    }
    for (const d of [near, far, tiny, close, shade]) d?.done();
    for (const { fine, rough } of outfits)
      for (const o of [fine, rough]) {
        if (!o.draw.n) continue;
        const end = endFor(o.ends, o.nearest * pixel);
        // even the nearest are so far off that nothing of it would show
        if (end === 0) o.inView = o.draw.n = 0;
        else o.draw.mesh.geometry.setDrawRange(0, end ?? Infinity);
        o.draw.done();
      }
  }
}

const AHEAD = new THREE.Vector3();
/** Math.hypot, in a fraction of the time: there are hundreds to ask about for every frame */
const long = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

/** Is it visible, and everything it's in? */
function shown(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
