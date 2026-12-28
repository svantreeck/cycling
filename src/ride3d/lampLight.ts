/**
 * The light of lamps and lanterns after dark: a pool of its color under each, and on the rider as they go by, with a
 * shadow from every lamp that's near. A lamp of three.js's would take time for every pixel of everything, near it or not.
 * Here each is a box as big as its light reaches, drawn into a small picture of how much light falls where once the scene
 * is: that takes only the pixels it's on, by how far off they are and which way they face, which the soft shade has
 * worked out already (shade.ts).
 */
import * as THREE from 'three/webgpu';
import type { Lamp } from './lights';
import { drawPass, passMaterial } from './passes';
import { LAYER, MIDDLE_M, REACH_M, RiderPictures } from './riderShadow';
import { facingOf } from './shade';
import { extend } from './shaders';
import {
  abs, attribute, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, diffuseColor, distance, dot, float, Fn, If, int, ivec2, length, max, min, mix, normalize, normalWorld, positionGeometry, positionWorld, renderGroup,
  screenCoordinate, screenSize, screenUV, select, shared, smoothstep, texture, uniformArray, varying, vec2, vec3, vec4, type Val,
} from './tsl';

/** they fade in between these distances from the rider (m): further off, a pool of light is only a line on the road */
const [SEEN_M, FULL_M] = [170, 120];
/** which of them are near is looked up again after this far (m) */
const AGAIN_M = 12;
/** at most so many: Jadewater's street has 200 */
export const MOST_LAMPS = 256;
/** so many light the rider at once, with a shadow for each */
const ON_RIDER = 4;
/** how wide each one's picture of the rider is (px) */
const SIZE_PX = 512;
/** how big a lamp is, from its middle (m): the bigger, the softer its shadows */
const LAMP_M = 0.24;
/** some light gets round to what faces a little away: on the rider, and on everything else */
const [ROUND_RIDER, ROUND] = [0.2, 0.1];

/** in the picture 1 stands for this much light (Lamp's `strong`) */
const WHITE = 3;
/** Under a lamppost things get so many times brighter than they were, plus this much of the light even if they're black. */
const [BRIGHTER, ON_BLACK] = [1.6, 0.02];
/** a shadow takes at most this much of what light there was */
const DARKEST = 0.8;
/** The light of a lamp by the side of the road only grazes it: its shadows are so many times as dark as that makes them. */
const GRAZING = 2;
/** the light on the rider, where one lamp is right by them: 1 is as much as makes white things white */
const BY_THEM = 1.2;

const UP = new THREE.Vector3(0, 1, 0);

interface Placed extends Lamp {
  light: THREE.Color;
  /** how much of its light reaches the rider, 0…1 */
  much: number;
}

/** one of no size, for where there are none */
const NONE: Placed = { at: new THREE.Vector3(), color: 0, light: new THREE.Color(0), reach: 0, pool: 0, much: 0 };

/** what a few lamps have to tell a shader */
const list = (values: unknown[], type: string): Val => uniformArray(values, type).setGroup(renderGroup);

/** All the lamps there are, and what those near the rider do to them. */
export class Lamps {
  private all: Placed[] = [];
  /** those near enough to be seen */
  near: Placed[] = [];
  private from = new THREE.Vector3(Infinity, 0, 0);
  /** those that light the rider the most, and the one after them */
  private best: Placed[] = [];
  /** the middle of the rider */
  readonly rider = new THREE.Vector3();
  /** of those that light the rider: where each is, and how much there is of its shadow */
  private spots = Array.from({ length: ON_RIDER }, () => new THREE.Vector4());
  /** its light on them, and how far off it is (m), or 0 if there's no such lamp */
  private colors = Array.from({ length: ON_RIDER }, () => new THREE.Vector4());
  /** from the world to its picture of them, 0…1 */
  private into = Array.from({ length: ON_RIDER }, () => new THREE.Matrix4());
  readonly told = { spots: list(this.spots, 'vec4'), colors: list(this.colors, 'vec4'), into: list(this.into, 'mat4') };
  /** off once there's no time for them */
  readonly live = { on: true };

  private pictures = new RiderPictures(ON_RIDER, SIZE_PX);
  private camera = new THREE.PerspectiveCamera();
  private drawn = false;

  constructor() {
    this.camera.layers.set(LAYER);
  }

  /** Note the lamps among some things that are where they'll stay. */
  take(o: THREE.Object3D) {
    o.traverse((x) => {
      const lamps = x.userData.lamps as Lamp[] | undefined;
      if (!lamps) return;
      x.updateWorldMatrix(true, false);
      for (const l of lamps) this.all.push({ ...l, at: l.at.clone().applyMatrix4(x.matrixWorld), light: new THREE.Color(l.color), much: 0 });
    });
  }

  /** Have them light the rider. */
  light(rider: THREE.Object3D) {
    this.drawn = false;
    rider.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) {
        if (!(m as THREE.MeshLambertMaterial).isMeshLambertMaterial || m.userData.lamplit) continue;
        m.userData.lamplit = true;
        // the brighter it is already the less is added: what's past white glows
        extend(m, 'lamps', { outgoing: (light) => light.add(min(diffuseColor.rgb.mul(this.onRider()), 1).mul(max(light.oneMinus(), 0))) }, this.live);
      }
    });
  }

  /** how much light they throw on a spot of the rider */
  private onRider = Fn(() => {
    const sum = vec3(0).toVar();
    for (let i = 0; i < ON_RIDER; i++) {
      const to = normalize(this.told.spots.element(i).xyz.sub(positionWorld));
      sum.addAssign(this.told.colors.element(i).rgb.mul(max(dot(normalWorld, to).add(ROUND_RIDER).div(1 + ROUND_RIDER), 0)));
    }
    return sum;
  });

  /** Work out which of them light the rider, who's at `at` on the road, and who may be leaning over: this way is `up` for them. */
  update(at: THREE.Vector3, up = UP) {
    const { rider, best } = this;
    rider.copy(at).addScaledVector(up, MIDDLE_M);
    if (this.from.distanceTo(rider) > AGAIN_M) {
      this.from.copy(rider);
      const off = (l: Placed) => l.at.distanceTo(rider);
      this.near = this.all.filter((l) => off(l) < SEEN_M + AGAIN_M).sort((a, b) => off(a) - off(b)).slice(0, MOST_LAMPS);
    }
    best.length = 0;
    for (const l of this.near) {
      l.much = Math.max(0, 1 - l.at.distanceToSquared(rider) / l.reach ** 2) ** 2;
      if (!l.much) continue;
      const less = best.findIndex((b) => b.much < l.much);
      best.splice(less < 0 ? best.length : less, 0, l);
      best.length = Math.min(best.length, ON_RIDER + 1);
    }
    // where the next one is as strong as the last of them they change places, so there neither gives any
    const next = best[ON_RIDER]?.much ?? 0;
    best.length = Math.min(best.length, ON_RIDER);
    // several at once light them no more than one can
    const all = Math.max(1, best.reduce((sum, l) => sum + l.much - next, 0));
    this.spots.forEach((spot, i) => {
      const l = best[i];
      if (!l) return [spot, this.colors[i]].forEach((v) => v.set(0, 0, 0, 0));
      const { r, g, b } = l.light;
      const left = l.much - next;
      spot.set(l.at.x, l.at.y, l.at.z, left / l.much);
      this.colors[i].set(r, g, b, 0).multiplyScalar((BY_THEM * left) / all).setW(l.at.distanceTo(rider));
    });
  }

  /** Draw the rider as each of those sees them, for the shadows. */
  draw(renderer: THREE.WebGPURenderer, rider: THREE.Object3D) {
    const { camera, pictures } = this;
    const half = renderer.coordinateSystem === THREE.WebGLCoordinateSystem ? 0.5 : 1;
    this.spots.forEach(({ x, y, z }, i) => {
      const off = this.colors[i].w;
      // once there's one anyway, while everything is still getting ready
      if (!off && this.drawn) return;
      camera.position.set(x, y, z);
      camera.lookAt(this.rider);
      camera.near = Math.max(0.05, off - REACH_M);
      camera.far = off + REACH_M;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.asin(Math.min(0.9, REACH_M / off)));
      camera.coordinateSystem = renderer.coordinateSystem;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // one kind of graphics counts depth from -1, the other from 0
      this.into[i].set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, half, 1 - half, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      pictures.take(renderer, rider, camera, i);
    });
    this.drawn = true;
  }

  /** how much of the light of one of those gets by the rider to a spot in the world, 0…1 */
  readonly letsBy: Val = Fn(([p, i]: Val[]) => {
    const at = this.told.into.element(i).mul(vec4(p, 1)).toVar();
    const on = at.xyz.div(at.w).toVar();
    const light = float(1).toVar();
    If(at.w.greaterThan(0).and(max(abs(on.x.sub(0.5)), abs(on.y.sub(0.5))).lessThan(0.5)).and(on.z.greaterThan(0)), () => {
      // the further behind them, as a share of how far off the lamp is, the softer
      const behind = max(at.w.div(this.told.colors.element(i).w).sub(1), 0);
      const soft = max(1.5 / SIZE_PX, behind.div(behind.add(1)).mul(LAMP_M / (2 * REACH_M))).toVar();
      light.assign(this.pictures.letsBy(vec3(on.xy, min(on.z, 1)), float(i), soft, 10));
    });
    return light;
  });

  dispose() {
    this.pictures.dispose();
  }
}

/** The picture of how much light falls where, and of the rider's shadows in it (alpha), for the effects (effects.ts). */
export class LampLight {
  private rough = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  /** the same, evened out over the pixels next to each: where the light ends at an edge, a curb's say, that would be in steps */
  private picture = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  private even = passMaterial();
  private look: Val = texture(this.picture.texture);
  private scene = new THREE.Scene();
  private boxes = new THREE.InstancedBufferGeometry();
  private spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST_LAMPS * 4), 4);
  private colors = new THREE.InstancedBufferAttribute(new Float32Array(MOST_LAMPS * 4), 4);
  private mat = new THREE.NodeMaterial();
  private had?: Placed[];
  private black = false;
  /** the middle of the rider, as the camera sees it */
  private rider = shared(new THREE.Vector3());

  /** `facings` is what the soft shade knows of every spot */
  constructor(
    private lamps: Lamps,
    facings: THREE.Texture,
  ) {
    const { boxes, mat, scene } = this;
    const box = new THREE.BoxGeometry(2, 2, 2);
    boxes.setIndex(box.index);
    boxes.setAttribute('position', box.getAttribute('position'));
    boxes.setAttribute('spot', this.spots);
    boxes.setAttribute('light', this.colors);
    // its far sides, as the camera may well be inside
    Object.assign(mat, { side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.drawLight(texture(facings));
    const mesh = new THREE.Mesh(boxes, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const rough = texture(this.rough.texture);
    // the graphics card mixes four pixels for each of these looks
    const looks = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => rough.sample(screenUV.add(vec2(x / 2, y / 2).div(screenSize))).level(0));
    this.even.fragmentNode = looks.reduce((a, b) => a.add(b)).div(looks.length);
  }

  private drawLight(facings: Val) {
    const { told, letsBy } = this.lamps;
    const [spot, color] = [attribute('spot', 'vec4'), attribute('light', 'vec4')];
    // which of those with a picture of the rider it is, counting from 1, and how much there is of its shadow
    const own = Array.from({ length: ON_RIDER }, (_, i) => told.spots.element(i)).map((s, i) => select(distance(s.xyz, spot.xyz).lessThan(0.01), vec3(i + 1, s.w, 0), vec3(0))).reduce((a, b) => a.add(b));
    const [slot, shadow] = [varying(own.x), varying(own.y)];
    // only a shadow needs a box as big as all its light: for a pool it only has to reach as far down
    const wide = select(own.x.greaterThan(0.5), spot.w, color.w);
    const [x, y, z] = [positionGeometry.x.mul(wide), select(positionGeometry.y.greaterThan(0), wide, spot.w.negate()), positionGeometry.z.mul(wide)];
    const seenBy = (p: Val) => cameraViewMatrix.mul(vec4(p, 1)).xyz;
    const [corner, lamp] = [varying(seenBy(spot.xyz.add(vec3(x, y, z)))), varying(seenBy(spot.xyz))];
    const [reach, pool] = [varying(spot.w), varying(color.w)];
    const light = varying(color.rgb.mul(smoothstep(FULL_M, SEEN_M, distance(lamp, this.rider)).oneMinus()));
    this.mat.vertexNode = cameraProjectionMatrix.mul(vec4(corner, 1));
    this.mat.fragmentNode = Fn(() => {
      const seen = facings.load(ivec2(screenCoordinate.xy)).toVar();
      const here = corner.div(corner.z.negate()).mul(abs(seen.w)).toVar();
      const small = seen.b.greaterThan(-0.4).and(seen.b.lessThan(0.6));
      const up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
      const to = lamp.sub(here).toVar();
      const off = max(length(to), 0.05).toVar();
      // blades of grass look every way, and the rider has the light on them already
      const facing = max(dot(select(small, up, facingOf(seen)), to.div(off)).add(ROUND).div(1 + ROUND), 0);
      const faces = select(small.and(distance(here, this.rider).lessThan(REACH_M)), 0, facing).toVar();
      const below = max(dot(to, up), 0).toVar();
      // a round pool under it, however far down, and as far up as it's wide
      const under = max(dot(to, to).sub(below.mul(below)).div(pool.mul(pool)).oneMinus(), 0).toVar();
      const end = smoothstep(0.75, 1, below.div(reach)).oneMinus();
      // the shadows reach further than that
      const near = max(dot(to, to).div(reach.mul(reach)).oneMinus(), 0).toVar();
      const around = near.mul(near).mul(min(faces.mul(GRAZING), 1)).toVar();
      const lets = float(1).toVar();
      If(slot.greaterThan(0.5).and(around.greaterThan(0.002)), () => {
        lets.assign(mix(1, letsBy(cameraWorldMatrix.mul(vec4(here, 1)).xyz, int(slot.sub(0.5))), shadow));
      });
      return vec4(light.mul(under).mul(under).mul(end).mul(faces).mul(lets), around.mul(lets.oneMinus()));
    })();
  }

  /** Put the light on the color of the scene, but for what's `lit` up itself. */
  fallOn(c: Val, lit: Val) {
    const light = this.look.sample(screenUV).level(0).toVar();
    // the brighter it is already the less is added: white paint isn't to glow
    const room = clamp(c.oneMinus(), 0, 1);
    const more = light.rgb.mul(WHITE * BRIGHTER).mul(c.add(ON_BLACK)).mul(room).mul(room).mul(lit.oneMinus()).toVar();
    c.mulAssign(min(light.a, DARKEST).oneMinus());
    c.addAssign(more);
  }

  /** Work it out for the scene as just drawn, and the soft shade with it. */
  draw(renderer: THREE.WebGPURenderer, camera: THREE.Camera) {
    const { near } = this.lamps;
    if (near !== this.had) {
      this.had = near;
      // with none there's still one to draw, so that the graphics card is ready for the first
      const drawn = near.length ? near : [NONE];
      drawn.forEach(({ at, light: { r, g, b }, reach, pool, strong = 1 }, i) => {
        this.spots.setXYZW(i, at.x, at.y, at.z, reach);
        this.colors.setXYZW(i, (r * strong) / WHITE, (g * strong) / WHITE, (b * strong) / WHITE, pool);
      });
      this.spots.needsUpdate = this.colors.needsUpdate = true;
      this.boxes.instanceCount = drawn.length;
    }
    if (!near.length && this.black) return;
    this.black = !near.length;
    this.rider.value.copy(this.lamps.rider).applyMatrix4(camera.matrixWorldInverse);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rough);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(was);
    drawPass(renderer, this.even, this.picture);
  }

  /** `w` by `h` is the size of the soft shade's own pictures */
  setSize(w: number, h: number) {
    for (const p of [this.rough, this.picture]) p.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  dispose() {
    for (const x of [this.rough, this.picture, this.even, this.boxes, this.mat]) x.dispose();
  }
}
