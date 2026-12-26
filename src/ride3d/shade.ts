/**
 * Soft shade where things meet, worked out from how far off every spot of the scene is once it's drawn, so nothing is drawn
 * twice. At half the size of the scene each way, or less on a dense screen (effects.ts): it's soft anyway, and costs a quarter as much.
 *
 * How the shade and its smoothing are worked out comes from three.js's GTAOPass, which it no longer has: copyright
 * 2010-2026 three.js authors, under the MIT license (https://github.com/mrdoob/three.js/blob/r187/LICENSE).
 */
import * as THREE from 'three/webgpu';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { drawPass, passMaterial } from './passes';
import { REACH_M } from './riderShadow';
import {
  abs, acos, array, clamp, cos, cross, distance, dot, float, floor, Fn, fract, getViewPosition, If, int, ivec2, length, Loop, max, mix, normalize, outputStruct, perspectiveDepthToViewZ, pow, screenCoordinate, screenUV, select,
  sign, sin, smoothstep, sqrt, texture, textureSize, uniform, vec2, vec3, vec4, type Val,
} from './tsl';

/**
 * How far the shade reaches from what casts it (m): enough to give treetops some roundness. The further, the more the shade
 * under trees comes and goes with what's in view.
 */
const SHADE_M = 6;
/** what stands this much nearer or farther than a spot isn't taken to be next to it (m) */
const BESIDE_M = SHADE_M * 1.5;
/** the shade on each spot is an average over about this long (s) */
const STEADY_S = 0.3;
/** the shade fades out between these distances from the camera (m): it's fine detail, and fog lies over it further off */
const FADE_M = [70, 200];
/**
 * Grass and the rider are small or thin, and always moving. Shade reaching meters from them would pulse on the ground
 * all round, so they only cast any on what's within the second of these distances, fading out from the first (m).
 */
const SMALL_M = [0.35, 1];
/** The far end of the sky, as the first step has it (m): as big as a half float goes. */
const SKY_M = 60000;

/** Each spot looks this many ways for what stands in its light, and this many times each way. */
const WAYS = 3;
const TIMES = 3;
/** Neighbors look different ways: which of 25, for each of 5 by 5 pixels, a magic square, so that they're even all over. */
const TURNS = [9, 3, 22, 16, 15, 2, 21, 20, 14, 8, 25, 19, 13, 7, 1, 18, 12, 6, 5, 24, 11, 10, 4, 23, 17];

/** That's grainy in a pattern five pixels across: smooth over a little more, with this many neighbors on a spiral. */
const NEAR = 16;
const NEAR_PX = 8;
const SPIRAL = Array.from({ length: NEAR }, (_, i) => {
  const [turn, out] = [(2 * Math.PI * 3 * i) / NEAR, 1 + (i / (NEAR - 1)) * (NEAR_PX - 1)];
  return vec2(Math.cos(turn) * out, Math.sin(turn) * out);
});

/** which pixel of a picture that's another size than this one, and how big that is */
function pixelOf(picture: Val) {
  const size = vec2(textureSize(picture, 0)).toVar();
  return { size, p: ivec2(screenUV.mul(size)).toVar() };
}

/** a step up the screen and one to the right, in pixels, which count from the top left */
const [RIGHT, UP] = [ivec2(1, 0), ivec2(0, -1)];

/** a picture to draw into, of the numbers something has to tell of every spot */
const picture = (filter: THREE.MagnificationTextureFilter = THREE.LinearFilter, count = 1) => new THREE.RenderTarget(1, 1, { count, type: THREE.HalfFloatType, depthBuffer: false, minFilter: filter, magFilter: filter });

/** which way each pixel turns the neighbors it's smoothed over */
function noise() {
  const simplex = new SimplexNoise();
  const tex = new THREE.DataTexture(Uint8Array.from({ length: 64 * 64 }, (_, i) => (simplex.noise(i >> 6, i % 64) * 0.5 + 0.5) * 255), 64, 64, THREE.RedFormat);
  tex.needsUpdate = true;
  return tex;
}

export class Shade {
  private noise = noise();
  private facing = picture(THREE.NearestFilter, 2);
  private rough = picture();
  private smooth = picture();
  /** the average, and that of the frame before: which is which changes every frame */
  private past = [picture(), picture()];
  /** from the world to the screen, a frame ago */
  private was = new THREE.Matrix4();
  private riderWas = new THREE.Vector3();
  /** what the steps are told */
  private told = {
    /** how the camera widens what it sees, across and up */
    lens: uniform(new THREE.Vector2()),
    projection: uniform(new THREE.Matrix4()),
    inverse: uniform(new THREE.Matrix4()),
    was: uniform(new THREE.Matrix4()),
    riderWas: uniform(new THREE.Matrix4()),
    /** the middle of the rider, as the camera sees it */
    rider: uniform(new THREE.Vector3()),
    /** the nearest and farthest the camera sees */
    reach: uniform(new THREE.Vector2()),
    turn: uniform(0),
    out: uniform(0),
    share: uniform(1),
  };
  private look: Val;
  private depth: Val;
  private steps: [THREE.NodeMaterial, THREE.RenderTarget][];
  private steady: THREE.NodeMaterial[];
  /** how much light is left at each spot */
  readonly texture: Val;

  /** `scene` is what it's worked out from, with its depth */
  constructor(scene: THREE.RenderTarget) {
    // what's looked at from all round, and so mostly waited for, has only one small number for each spot
    for (const t of [this.facing.textures[1], this.rough.texture, this.smooth.texture]) t.format = THREE.RedFormat;
    this.look = texture(scene.texture);
    this.depth = texture(scene.depthTexture!);
    const step = (node: Val) => Object.assign(passMaterial(), { fragmentNode: node });
    this.steps = [
      [step(this.faces()), this.facing],
      [step(this.shades()), this.rough],
      [step(this.smooths()), this.smooth],
    ];
    this.steady = [0, 1].map((i) => step(this.steadies(this.past[1 - i].texture)));
    this.texture = texture(this.past[0].texture);
  }

  /** where a spot is, as the camera sees it, by its depth in the scene */
  private placeAt(at: Val, depth: Val): Val {
    return getViewPosition(at, depth, this.told.inverse);
  }

  /**
   * What the shade needs to know of every spot, in one small picture: which way it faces, as the camera sees it, what kind
   * of thing it is (tagSmall's alpha), and how far off. Telling which way takes nine looks at the depth of the scene.
   * A second one has only how far off, below 0 for what's small, and as far as the sky for what's lively.
   */
  private faces() {
    const { reach } = this.told;
    const seen = Fn(() => {
      const { size, p } = pixelOf(this.depth);
      const depthAt = (x: number, y: number) => this.depth.load(p.add(RIGHT.mul(x)).add(UP.mul(y))).r;
      const seen = vec4(0, 0, 1, SKY_M).toVar();
      const c = depthAt(0, 0).toVar();
      If(c.lessThan(1), () => {
        const [l, r, b, t] = [depthAt(-1, 0).toVar(), depthAt(1, 0).toVar(), depthAt(0, -1).toVar(), depthAt(0, 1).toVar()];
        // on each axis go by the side that's level with what's beyond it: across the other there's an edge
        const left = abs(l.mul(2).sub(depthAt(-2, 0)).sub(c)).lessThan(abs(r.mul(2).sub(depthAt(2, 0)).sub(c)));
        const below = abs(b.mul(2).sub(depthAt(0, -2)).sub(c)).lessThan(abs(t.mul(2).sub(depthAt(0, 2)).sub(c)));
        const here = this.placeAt(screenUV, c).toVar();
        const [px, py] = [vec2(RIGHT).div(size), vec2(UP).div(size)];
        const dx = select(left, here.sub(this.placeAt(screenUV.sub(px), l)), this.placeAt(screenUV.add(px), r).sub(here));
        const dy = select(below, here.sub(this.placeAt(screenUV.sub(py), b)), this.placeAt(screenUV.add(py), t).sub(here));
        const normal = normalize(cross(dx, dy)).toVar();
        // the third part of it follows from the others, but for its sign, which goes with the distance
        const away = perspectiveDepthToViewZ(c, reach.x, reach.y).negate();
        seen.assign(vec4(normal.xy, this.look.sample(screenUV).level(0).a, away.mul(select(normal.z.lessThan(0), -1, 1))));
      });
      return seen;
    })();
    const [kind, away] = [seen.b, abs(seen.w)];
    // both at the end, not from within the function: only there three.js takes more than one
    return outputStruct(seen, vec4(select(kind.lessThan(-0.4), SKY_M, select(kind.greaterThan(0.6), away, away.negate())), 0, 0, 1));
  }

  /** which way a spot of that picture faces */
  private facingOf(seen: Val): Val {
    return vec3(seen.xy, sign(seen.w).mul(sqrt(max(0, dot(seen.xy, seen.xy).oneMinus()))));
  }

  /** where one is that's `away` from the camera, going by the middle of its pixel */
  private placeOf(at: Val, away: Val, size: Val): Val {
    const middle = floor(at.mul(size)).add(0.5).div(size);
    return vec3(middle.mul(2).sub(1).mul(vec2(1, -1)).div(this.told.lens), -1).mul(away);
  }

  /** How much light is left at each spot, from how high what's around it stands. */
  private shades() {
    const { lens, rider, turn: allTurn, out } = this.told;
    const [facings, fars] = this.facing.textures.map((t) => texture(t));
    return Fn(() => {
      const size = vec2(textureSize(facings, 0)).toVar();
      const seen = facings.sample(screenUV).level(0).toVar();
      const ownKind = seen.b;
      const result = float(1).toVar();
      // lively things take none, and it has faded out far off
      If(ownKind.greaterThanEqual(-0.4).and(abs(seen.w).lessThanEqual(FADE_M[1])), () => {
        const here = this.placeAt(screenUV, this.depth.load(pixelOf(this.depth).p).r).toVar();
        const toEye = normalize(here.negate()).toVar();
        const facing = this.facingOf(seen).toVar();

        /** the horizon as seen so far one way, raised by whatever stands `off` from here; the further out, the less */
        const horizon = (high: Val, off: Val, share: Val) => {
          const at = here.add(off).toVar();
          // without a matrix: the camera looks straight ahead
          const uv = at.xy.mul(lens).mul(vec2(1, -1)).div(at.z.negate()).mul(0.5).add(0.5).toVar();
          const other = fars.sample(uv).level(0).r.toVar();
          const found = this.placeOf(uv, abs(other), size).toVar();
          const to = found.sub(here).toVar();
          const up = dot(toEye, normalize(to)).toVar();
          // only what would add shade counts
          If(abs(to.z).lessThan(BESIDE_M).and(up.greaterThan(high)), () => {
            // what's small does nothing beyond its reach, and what's lively never does. The rider shades nothing but
            // themselves: on the road it would trail behind them, and they have a shadow (riderShadow.ts)
            const own = distance(found, rider).lessThan(REACH_M).and(ownKind.greaterThan(0.6));
            const counts = select(own, 0, select(other.greaterThan(0), 1, smoothstep(SMALL_M[0], SMALL_M[1], length(to)).oneMinus()));
            high.addAssign(max(0, mix(-1, up, counts).sub(high).mul(share)));
          });
        };

        const p = ivec2(screenCoordinate.xy).mod(ivec2(5));
        const own = array(TURNS.map((n) => float((n / 25) * Math.PI * 2))).element(p.y.mul(5).add(p.x)).toVar();
        const light = float(0).toVar();
        Loop({ start: int(0), end: int(WAYS), type: 'int', condition: '<' }, ({ i }: Val) => {
          const turn = own.add(allTurn).add(float(i).div(WAYS).mul(Math.PI)).toVar();
          const way = vec3(cos(turn), sin(turn), 0).toVar();
          // how the spot faces within the slice of the view that goes this way
          const side = normalize(cross(way, toEye)).toVar();
          const inSlice = normalize(facing.sub(side.mul(dot(facing, side)))).toVar();
          const along = cross(inSlice, side).toVar();
          const a = dot(toEye, along).toVar();
          const b = a.negate().toVar();
          // other distances each time, so that a few will do
          const back = select(fract(out.add(cos(own).mul(0.5).add(0.5).mul(7)).add(float(i).mul(0.37))).lessThan(0.5), 0.5, 1).toVar();
          Loop({ start: int(0), end: int(TIMES), type: 'int', condition: '<', name: 'j' }, ({ j }: Val) => {
            const t = float(j).add(back).div(TIMES).toVar();
            const off = way.mul(t.mul(t).mul(SHADE_M)).toVar();
            const share = mix(1, float(2).div(float(j).add(2)), 0.2).toVar();
            horizon(a, off, share);
            horizon(b, off.negate(), share);
          });
          const high = vec2(a, b).toVar();
          const low = sqrt(max(vec2(1).sub(high.mul(high)), 0)).toVar();
          const lit = vec2(acos(high.y).sub(acos(high.x)).add(low.x.mul(high.x)).sub(low.y.mul(high.y)), float(2).sub(dot(high, high))).mul(0.5);
          light.addAssign(dot(lit, vec2(dot(inSlice, cross(side, toEye)), dot(inSlice, toEye))));
        });
        const left = pow(clamp(light.div(WAYS), 0, 1), 1.27);
        result.assign(mix(left, 1, smoothstep(FADE_M[0], FADE_M[1], here.z.negate())));
      });
      return vec4(vec3(result), 1);
    })();
  }

  /** The same, smoothed over neighbors on the same surface. */
  private smooths() {
    const [facings, shades, noise] = [this.facing.texture, this.rough.texture, this.noise].map((t) => texture(t));
    return Fn(() => {
      const size = vec2(textureSize(facings, 0)).toVar();
      const seen = facings.sample(screenUV).level(0).toVar();
      const result = float(1).toVar();
      // white already: the sky, and what's too far off to have any shade
      If(abs(seen.w).lessThanEqual(FADE_M[1]), () => {
        const facing = this.facingOf(seen).toVar();
        const here = this.placeAt(screenUV, this.depth.load(pixelOf(this.depth).p).r).toVar();
        const own = shades.sample(screenUV).level(0).r.toVar();
        const turn = noise.load(ivec2(screenCoordinate.xy).mod(ivec2(64))).r.mul(Math.PI * 2).toVar();
        const [sum, weight] = [own.toVar(), float(1).toVar()];
        Loop({ start: int(0), end: int(NEAR), type: 'int', condition: '<' }, ({ i }: Val) => {
          const at = array(SPIRAL).element(i).toVar();
          const both = at.x.add(at.y);
          const uv = screenUV.add(vec2(sin(turn).mul(both), cos(turn).mul(both)).div(size)).toVar();
          const near = facings.sample(uv).level(0).toVar();
          If(abs(near.w).lessThan(SKY_M / 2), () => {
            const shade = shades.sample(uv).level(0).r.toVar();
            const level = abs(dot(here.sub(this.placeOf(uv, abs(near.w), size)), facing));
            const alike = max(abs(shade.sub(own)).div(10).oneMinus(), 0).mul(max(level.div(4).oneMinus(), 0));
            const w = alike.mul(sqrt(max(dot(facing, this.facingOf(near)), 0))).toVar();
            sum.addAssign(w.mul(shade));
            weight.addAssign(w);
          });
        });
        result.assign(sum.div(weight));
      });
      return vec4(vec3(result), 1);
    })();
  }

  /**
   * Each frame's shade is a rough guess that depends on where things fall on the screen: on its own it shimmers as you
   * ride. So this keeps an average for every spot, found again by where it was on the screen a frame ago. It holds the
   * shade, how far off the spot is and what kind of thing it is (1 the rider, 2 something lively), to tell when something
   * else was there. The rider takes theirs along.
   */
  private steadies(before: THREE.Texture) {
    const { inverse, projection, rider, riderWas, was: allWas, reach, share } = this.told;
    const [now, past] = [texture(this.smooth.texture), texture(before)];
    return Fn(() => {
      const { p: full } = pixelOf(this.depth);
      const fresh = now.sample(screenUV).level(0).r.toVar();
      const depth = this.depth.load(full).r.toVar();
      const away = perspectiveDepthToViewZ(depth, reach.x, reach.y).negate().toVar();
      const view = getViewPosition(screenUV, depth, inverse).toVar();
      const a = this.look.sample(screenUV).level(0).a.toVar();
      const isRider = distance(view, rider).lessThan(REACH_M).and(a.lessThan(0.6)).toVar();
      const kind = select(a.lessThan(-0.4), 2, select(isRider, 1, 0)).toVar();
      const clip = projection.mul(vec4(view, 1)).toVar();
      clip.divAssign(clip.w);
      const was = select(isRider, riderWas.mul(clip), allWas.mul(clip)).toVar();
      const wasAway = was.w.mul(away).toVar();
      const size = ivec2(textureSize(past, 0)).toVar();
      const at = was.xy.div(was.w).mul(vec2(0.5, -0.5)).add(0.5).mul(vec2(size)).sub(0.5).toVar();
      const part = fract(at).toVar();
      const [sum, weight] = [float(0).toVar(), float(0).toVar()];
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const p = ivec2(floor(at)).add(ivec2(x, y)).toVar();
        const old = past.load(clamp(p, ivec2(0), size.sub(1))).rgb.toVar();
        const inside = p.x.greaterThanEqual(0).and(p.y.greaterThanEqual(0)).and(p.x.lessThan(size.x)).and(p.y.lessThan(size.y));
        const same = abs(old.g.sub(wasAway)).lessThanEqual(wasAway.mul(0.08)).and(abs(old.b.sub(kind)).lessThanEqual(0.5));
        const near = (x ? part.x : part.x.oneMinus()).mul(y ? part.y : part.y.oneMinus());
        const w = select(inside.and(same), near, 0).toVar();
        sum.addAssign(w.mul(old.r));
        weight.addAssign(w);
      }
      return vec4(select(weight.greaterThan(0.01), mix(sum.div(max(weight, 0.01)), fresh, share), fresh), away, kind, 1);
    })();
  }

  /** Work it out for the scene as just drawn. `dt` is how long since the last frame (s), and `riderAt` the middle of the rider. */
  draw(renderer: THREE.WebGPURenderer, { near, far, projectionMatrix, projectionMatrixInverse, matrixWorld, matrixWorldInverse }: THREE.PerspectiveCamera, dt: number, riderAt: THREE.Vector3) {
    const { told, was, riderWas, steady, past } = this;
    const { elements: e } = projectionMatrix;
    told.lens.value.set(e[0], e[5]);
    told.projection.value.copy(projectionMatrix);
    told.inverse.value.copy(projectionMatrixInverse);
    told.rider.value.copy(riderAt).applyMatrix4(matrixWorldInverse);
    told.reach.value.set(near, far);
    // turns that never repeat, and leave no gaps
    told.turn.value = (told.turn.value + Math.PI * 0.618034) % (Math.PI * 2);
    told.out.value = (told.out.value + 0.754878) % 1;
    told.share.value = 1 - Math.exp(-dt / STEADY_S);
    // from the screen now to the world, and to the screen a frame ago; for the rider, by way of where they were
    const world = new THREE.Matrix4().multiplyMatrices(matrixWorld, projectionMatrixInverse);
    told.was.value.multiplyMatrices(was, world);
    told.riderWas.value.makeTranslation(riderWas.sub(riderAt)).premultiply(was).multiply(world);
    was.multiplyMatrices(projectionMatrix, matrixWorldInverse);
    riderWas.copy(riderAt);
    for (const [mat, to] of this.steps) drawPass(renderer, mat, to);
    drawPass(renderer, steady[0], past[0]);
    this.texture.value = past[0].texture;
    past.reverse();
    steady.reverse();
  }

  /** `w` by `h` is the size of its own pictures */
  setSize(w: number, h: number) {
    for (const p of [this.facing, this.rough, this.smooth, ...this.past]) p.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  dispose() {
    for (const x of [this.noise, this.facing, this.rough, this.smooth, ...this.past, ...this.steps.map(([mat]) => mat), ...this.steady]) x.dispose();
  }
}
