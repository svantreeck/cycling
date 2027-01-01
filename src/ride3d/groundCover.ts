/**
 * What the ground is covered with: grass in natural patches, worn through to the earth here and there, and a gravel edge
 * along the road. It's worked out for every pixel from its place in the world, with one small repeating picture, so it
 * runs on across everything it's on (the land, the verges, a railway's banks) without a seam.
 */
import * as THREE from 'three/webgpu';
import { carvingLive } from './carved';
import { noRock, rockAt } from './cliffs';
import type { SceneLook } from './looks';
import { extend } from './shaders';
import { Once, type Steps } from './steps';
import { abs, attribute, cameraPosition, clamp, cross, dFdx, dFdy, diffuseColor, distance, dot, float, fromCorners, fwidth, max, mix, normalize, positionWorld, property, sin, smoothstep, texture, turned, varying, vec2, vec3, vec4, paint, type Val } from './tsl';
import { risesBy, steepIn } from './uneven';

/** the picture's side in pixels */
const PX = 512;
/**
 * The squares it covers: up close, a wider one, one for large patches, and one as wide as a hill (m). Each is turned its own
 * way, so that no two ever line up, and the last bends the one before it: from far off you'd see the same patch over and
 * over in rows.
 */
export const NEAR_M = 3.7;
const WIDE_M = 17;
const FAR_M = 173;
const HILL_M = 787;
/** how far the gravel beside a road stands out (m) */
const GRAVEL_M = 0.015;
/** the bend, as a share of the large patches' square */
const BEND = 0.4;
/** the wider square's patches are gone by the second of these distances from the camera, before its rows show (m) */
const WIDE_SEEN_M = [90, 420];

type Pen = CanvasRenderingContext2D;
type Rand = () => number;
/** it rests after drawing so many of them */
const THINGS = 200;

const gray = (k: number, a = 1) => `rgba(${k},${k},${k},${a})`;

/** Draw one of its patterns, in grays: `n` things of up to `reach` pixels, each somewhere. One is drawn again across whichever edges it crosses, so that it repeats. */
function* pattern(rand: Rand, back: number, n: number, reach: number, thing: (g: Pen) => (x: number, y: number) => void): Steps<Float32Array> {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = gray(back);
  g.fillRect(0, 0, PX, PX);
  for (let i = 0; i < n; i++) {
    const [x, y] = [rand() * PX, rand() * PX];
    const at = thing(g);
    for (const u of x + reach > PX ? [x, x - PX] : [x]) for (const v of y + reach > PX ? [y, y - PX] : [y]) at(u, v);
    if (i % THINGS === THINGS - 1) yield;
  }
  const { data } = g.getImageData(0, 0, PX, PX);
  const out = new Float32Array(PX * PX);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4] / 255;
  return out;
}

/** little tussocks, a few blades fanning up from each */
const blades = (rand: Rand) =>
  pattern(rand, 112, 1500, 32, (g) => {
    const [lean, tone] = [(rand() - 0.5) * 0.9, 70 + rand() * 120];
    const tuft = Array.from({ length: 3 + Math.floor(rand() * 4) }, () => ({ foot: (rand() - 0.5) * 9, out: lean + (rand() - 0.5) * 1.1, long: 9 + rand() * 15, tone: tone + rand() * 40 }));
    return (x, y) => {
      g.lineWidth = 1.7;
      for (const b of tuft) {
        const u = x + b.foot;
        g.strokeStyle = gray(b.tone, 0.8);
        g.beginPath();
        g.moveTo(u, y);
        g.quadraticCurveTo(u + b.out * b.long * 0.3, y - b.long * 0.6, u + b.out * b.long, y - b.long);
        g.stroke();
      }
    };
  });

/** `n` stones of up to `big` pixels across, each with its shadow */
const stones = (rand: Rand, n: number, big: number, back: number) =>
  pattern(rand, back, n, big + 2, (g) => {
    const [r, flat, turn, tone] = [big * (0.35 + rand() ** 2 * 0.65), 0.6 + rand() * 0.4, rand() * 3, 110 + rand() * 120];
    return (x, y) => {
      for (const [off, size, fill] of [[1.4, 1, gray(30, 0.55)], [0, 0.9, gray(tone)]] as const) {
        g.fillStyle = fill;
        g.beginPath();
        g.ellipse(x + off * 0.7, y + off, r * size, r * flat * size, turn, 0, Math.PI * 2);
        g.fill();
      }
    };
  });

/** Smooth noise that repeats, in several sizes at once: `[how many across, how much]`. */
export function clouds(rand: Rand, px: number, sizes: [number, number][]) {
  const out = new Float32Array(px * px);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (const [n, much] of sizes) {
    const knots = Array.from({ length: n * n }, rand);
    for (let y = 0; y < px; y++) {
      const j = Math.floor((y / px) * n);
      const v = ease((y / px) * n - j);
      const [low, high] = [j * n, ((j + 1) % n) * n];
      for (let x = 0; x < px; x++) {
        const i = Math.floor((x / px) * n);
        const u = ease((x / px) * n - i);
        const k = (i + 1) % n;
        out[y * px + x] += much * ((knots[low + i] * (1 - u) + knots[low + k] * u) * (1 - v) + (knots[high + i] * (1 - u) + knots[high + k] * u) * v);
      }
    }
  }
  return out;
}

/** Bytes that average out at the middle gray, so that a pattern neither lightens nor darkens what it's on. */
export function level(k: Float32Array, contrast = 1) {
  let sum = 0;
  for (let i = 0; i < k.length; i++) sum += k[i];
  const mean = sum / k.length;
  const out = new Uint8Array(k.length);
  for (let i = 0; i < k.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(((k[i] - mean) * contrast + 0.5) * 255)));
  return out;
}

/** red: grass, green: gravel, blue: earth, alpha: soft clouds that say what lies where. Every route has the same one. */
export const coverPicture = new Once(function* () {
  let s = 9177;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const data = new Uint8Array(PX * PX * 4);
  const put = (k: number, part: Uint8Array) => {
    for (let i = 0; i < part.length; i++) data[i * 4 + k] = part[i];
  };
  put(0, level(yield* blades(rand)));
  yield;
  put(1, level(yield* stones(rand, 4200, 6.5, 96)));
  yield;
  put(2, level(yield* stones(rand, 330, 6, 128)));
  yield;
  put(3, level(clouds(rand, PX, [[4, 0.5], [9, 0.28], [23, 0.14], [61, 0.08]]), 1.7));
  const made = new THREE.DataTexture(data, PX, PX);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  // seen at a slant from the road
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
});

/** Reads the picture, at a place in it: for the ground here, and what lies on it (snowline.ts). */
export const cover = (at: Val): Val => texture(coverPicture.now, at);

/** which way snow leans at a place, packed into ripples by the wind: up to the light, or away from it */
export function driftAt(p: Val): Val {
  const q = turned(p, 0.94, 0.34, -0.34, 0.94).div(vec2(17, 52)).toVar();
  return cover(q).a.sub(cover(q.add(vec2(0.018, 0.003))).a);
}

/**
 * What else a piece of ground says about itself, in an attribute of that name, the first of which is how much of its own color
 * shows. A `verge`: how far from the road's edge it is, as a share of `wide` meters, and how much it still has the look of a
 * roadside, 1 at the road and 0 where it meets the land. `own`: how far inside the edge of a beach's sand it is (sandShare),
 * by a lake at `lakeY`; that goes on a `shoreline` material (meadow.ts). All of them have `facing`: which way it faces, for the light (slopes.ts), and for
 * `own` by how much it's too steep for grass.
 */
export type GroundKind = { of: 'land' } | { of: 'verge'; wide: number } | { of: 'own'; lakeY?: number };
const ROCK = ['#746e65', '#968d80'];
/** is this pixel on a beach? For what's added before (meadow.ts, shoreline) */
export const onBeach = property('bool', 'onBeach');
const SAND = '#ecd6a2';
/** the edge of the sand is known this far either way of it (m): further than the pixels wander from it below */
const SAND_EDGE_M = 8;
/** What a corner says about sand, `inside` meters from its edge: a half there, more in the sand, and 0 where there's none about. */
export const sandShare = (inside = -Infinity) => Math.min(1, Math.max(0, 0.5 + inside / (2 * SAND_EDGE_M)));

/** feet leave dents this deep, and soft lumps this high between them, from a picture of so many meters */
const FEET = { deep: 0.035, lumps: 0.18, square: 9.7 };
/** those are larger than gravel, so they show from further off (m) */
export const FEET_SEEN_M = [16, 50];
/** How steep loose ground is where many have walked. */
export function trampled(spot: Val): Val {
  const high = (by: Val): Val => dot(cover(spot.xz.add(by).div(FEET.square)).ba, vec2(-FEET.deep, FEET.lumps));
  return steepIn(high, high(vec2(0)).toVar(), 0.04);
}

/** where nobody went, the wind makes ripples in the sand: so far apart, and so high (m) */
const RIPPLES = { apart: 0.21, high: 0.007 };

/** How steep a beach's sand is at a place. */
function sandRises(spot: Val, wide: Val): Val {
  const across = vec2(0.96, 0.28);
  const phase = dot(spot.xz, across).div(RIPPLES.apart).add(wide.a.mul(9)).mul(2 * Math.PI).toVar();
  // a row that's finer than the pixels would shimmer
  const clear = smoothstep(0.5, 1.6, fwidth(phase)).oneMinus();
  const ripples = across.mul(sin(phase)).mul((RIPPLES.high * Math.PI) / RIPPLES.apart).mul(clear);
  return mix(ripples, trampled(spot), smoothstep(0.4, 0.52, wide.a));
}

/** sand: ripples across the wind, trodden here and there, and dark where the lake has wetted it */
function sandAt(spot: Val, lakeY: number, much: Val, { near, wide, far }: Record<'near' | 'wide' | 'far', Val>) {
  const across = turned(spot.xz, 0.96, 0.28, -0.28, 0.96).div(vec2(2.3, 5.5)).toVar();
  const ripple = cover(across).a.sub(cover(across.add(vec2(0.035, 0))).a).mul(smoothstep(25, 140, distance(spot, cameraPosition)).oneMinus());
  const trodden = smoothstep(0.42, 0.6, wide.a).toVar();
  const up = spot.y.sub(lakeY).add(wide.a.sub(0.5).mul(0.35)).add(near.a.sub(0.5).mul(0.1));
  const wet = smoothstep(0.35, 1.25, up.add(wide.b.sub(0.5).mul(0.5))).oneMinus().toVar();
  const light = ripple.mul(0.85).mul(trodden.mul(0.7).oneMinus()).mul(wet.mul(0.6).oneMinus()).add(1).add(trodden.mul(0.3).add(0.2).mul(near.b.sub(0.5))).add(near.g.sub(0.5).mul(0.13));
  if (carvingLive.on) risesBy(sandRises(spot, wide).mul(wet.oneMinus()).mul(much), FEET_SEEN_M);
  const sand = paint(SAND).mul(mix(vec3(1.04, 1.03, 1.02), vec3(0.93, 0.9, 0.85), smoothstep(0.35, 0.65, far.mul(0.5).add(wide.a.mul(0.5)))));
  return sand.mul(light).mul(mix(vec3(1), vec3(0.6, 0.55, 0.5), wet));
}

/** The ground of several lands that run into each other: how each looks, the lowest its road goes, and how much of it there is where. */
export interface Blend {
  looks: SceneLook[];
  lowYs: number[];
  /** a picture with a share for each land but the last, which has the rest, laid over the ground from (minX, minZ), and how many meters each way it covers */
  shares: THREE.Texture;
  from: [number, number];
  size: [number, number];
}
/** how much of the ground at a place is each land's: the first four */
export const sharesAt = ({ shares, from, size }: Blend, spot: Val): Val => texture(shares, spot.xz.sub(vec2(...from)).div(vec2(...size))).level(0);

/** The colors and numbers of a look, one land's or a blend of several. */
export function tones(look: SceneLook, blend: Blend | undefined, spot: Val) {
  const lands = blend && sharesAt(blend, spot).toVar();
  const share = lands && [lands.x, lands.y, lands.z, lands.w, max(dot(lands, vec4(1)).oneMinus(), 0).toVar()];
  const each = (of: (l: SceneLook, i: number) => Val) => blend!.looks.map((l, i) => of(l, i).mul(share![i])).reduce((a, b) => a.add(b));
  return {
    color: (key: 'grass' | 'high' | 'patch' | 'shoulder' | 'earth' | 'gravel' | 'plain') => (blend ? each((l) => paint(l[key])).toVar() : paint(look[key])),
    number: (of: (l: SceneLook, i: number) => number) => (blend ? each((l, i) => float(of(l, i))).toVar() : of(look, 0)),
  };
}

/** Cover a material with a route's ground. Whatever is to lie on top of that (snow, sand) has to be added before. */
export function groundCover<M extends THREE.Material>(mat: M, look: SceneLook, lowY: number, kind: GroundKind = { of: 'land' }, blend?: Blend): M {
  const lakeY = kind.of === 'own' ? kind.lakeY : undefined;
  // the look and the lake are the same all over a world, and each world has shaders of its own
  const key = `ground ${kind.of}${kind.of === 'verge' ? ` ${kind.wide}` : ''}${lakeY === undefined ? '' : ' beach'}`;
  return extend(mat, key, {
    colored() {
      const spot = positionWorld;
      const { color, number } = tones(look, blend, spot);
      // the more of it there is, the thinner the clouds need to be
      const patchFrom = number((l) => 0.63 - 0.3 * l.patchShare);
      const says = kind.of === 'land' ? null : fromCorners(attribute(kind.of, 'vec4')).toVar();
      const at = turned(spot.xz, 0.8, 0.6, -0.6, 0.8).toVar();
      const near = cover(spot.xz.div(NEAR_M)).toVar();
      const wide = cover(at.div(WIDE_M)).toVar();
      const hill = cover(turned(spot.xz, 0.39, 0.92, -0.92, 0.39).div(HILL_M)).a.sub(0.5).toVar();
      const farther = cover(at.yx.div(FAR_M).add(vec2(1, -0.6).mul(hill.mul(BEND)))).a;
      const far = farther.sub(0.5).mul(0.8).add(hill.mul(0.6)).add(0.5).toVar();
      wide.a.assign(mix(wide.a, 0.5, smoothstep(WIDE_SEEN_M[0], WIDE_SEEN_M[1], distance(spot, cameraPosition))));
      const tuft = near.r.sub(0.5).toVar();
      // greener in the hollows of the clouds, and a second color where they're thick
      const lies = far.mul(0.62).add(wide.a.mul(0.38)).toVar();
      const high = clamp(spot.y.sub(number((_, i) => (blend ? blend.lowYs[i] : lowY))).div(250), 0, 1).mul(0.8);
      const grass = mix(color('grass'), color('high'), high.add(smoothstep(0.36, 0.5, lies).oneMinus().mul(0.45))).toVar();
      grass.assign(mix(grass, color('patch'), smoothstep(patchFrom, blend ? patchFrom.add(0.07) : patchFrom + 0.07, lies.add(tuft.mul(0.12))).mul(0.55)));
      if (kind.of === 'verge') grass.assign(mix(grass, color('shoulder'), smoothstep(0.35, 1, says.z).mul(0.55)));
      const earth = color('earth');
      const grit = near.b.mul(0.72).add(0.62).toVar();
      const land = grass.mul(tuft.mul(1.25).add(wide.r.sub(0.5).mul(0.5)).add(1)).toVar();
      land.assign(mix(land, mix(earth, grass, 0.3).mul(grit), smoothstep(0.8, 0.86, far.mul(0.45).add(wide.a.mul(0.55)).add(tuft.mul(0.2))).mul(0.7)));
      // lush grass
      if (says) land.assign(mix(land, diffuseColor.rgb.mul(near.b.sub(0.5).mul(0.6).add(wide.b.sub(0.5).mul(0.4)).add(1)), says.x));
      if (kind.of === 'verge') {
        // gravel spilling out from the road, on to trodden earth
        const out = says.y.mul(kind.wide).add(wide.a.sub(0.5).mul(1.5)).add(near.a.sub(0.5).mul(0.7)).toVar();
        land.assign(mix(land, mix(earth, grass, 0.45).mul(grit), smoothstep(0.9, 1.6, out).oneMinus().mul(0.75)));
        const stony = smoothstep(0.7, 0.95, out).oneMinus().toVar();
        land.assign(mix(land, color('gravel').mul(near.g.mul(1.1).add(0.45)), stony));
        if (carvingLive.on) {
          // and the small stones on the earth beyond it
          const much = vec2(stony, smoothstep(0.9, 1.6, out).oneMinus().mul(0.6)).toVar();
          const high = (of: Val): Val => dot(of.gb, much);
          risesBy(steepIn((by) => high(cover(spot.xz.add(by).div(NEAR_M))), high(near), 0.013).mul(GRAVEL_M));
        }
      }
      const facing = varying(attribute('facing', 'vec4')).toVar();
      noRock(normalize(facing.xyz));
      if (kind.of === 'own') {
        // rock where it's too steep for grass, and sand
        // its edge wanders, but not out on to level ground at the top of a cliff
        const level = smoothstep(0.94, 0.98, abs(normalize(cross(dFdx(spot), dFdy(spot))).y));
        const rocky = smoothstep(-0.03, 0.03, facing.w.add(wide.a.sub(0.5).mul(0.5)).add(tuft.mul(0.3)).sub(level.mul(2))).toVar();
        const rock = mix(paint(ROCK[0]), paint(ROCK[1]), smoothstep(0.3, 0.7, far)).mul(rockAt(spot, rocky, cover));
        land.assign(mix(land, rock, rocky));
        if (lakeY !== undefined) {
          // the grass comes out on to it in tongues and tufts
          const inside = says.y.sub(0.5).mul(2 * SAND_EDGE_M).add(wide.a.sub(0.5).mul(5)).add(near.a.sub(0.5).mul(1.6)).sub(tuft.mul(1.5)).toVar();
          const sandy = smoothstep(-0.15, 0.15, inside).toVar();
          land.assign(mix(land, sandAt(spot, lakeY, sandy, { near, wide, far }), sandy));
          // but for the mud on the lake's bed
          onBeach.assign(inside.greaterThan(0).and(spot.y.greaterThan(lakeY - 0.3)));
        } else onBeach.assign(false);
      }
      diffuseColor.rgb.assign(land);
    },
  });
}
