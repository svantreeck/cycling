/**
 * What can't be seen because something stands in front of it: in a town most houses are behind other houses. Now and then
 * the big walls, the roofs and the land are drawn into a small picture that only says how far off they are, with some room
 * round the view. It's read back a few frames later, and then a thing is hidden if all of the picture where it would be is
 * nearer than the thing is. In doubt it's drawn.
 *
 * The same picture says where water shows, so that no more than that is drawn again for its reflection (reflections.ts).
 */
import * as THREE from 'three/webgpu';
import { drawPass, passMaterial } from './passes';
import { ceil, float, floor, Fn, ivec2, log2, max, min, perspectiveDepthToViewZ, screenCoordinate, select, texture, uniform, vec2, vec4 } from './tsl';

/** what's read back is this wide, and the picture itself so many times as wide and tall: of those only the farthest counts */
const WIDE = 256;
const TIMES = 3;
/** it shows this much more than the view each way, so that turning brings in nothing it hasn't seen */
const ROOM = 1.25;
/** what stands in the way may have moved over by this many of its squares by the time it's read back; up or down it hardly does */
const MOVED = [3, 0];
/** a thing has to be this much farther than what hides it, as a share and in meters */
const BEHIND = 1.01;
const BEHIND_M = 0.5;
/** once you've moved or turned more than this since, it says nothing (m, and the cosine) */
const STALE_M = 4;
const STALE_COS = Math.cos((12 * Math.PI) / 180);
/** it looks again once you've moved or turned this much, or after so many frames, as what's in the way may still have been on its way (m, and the cosine) */
const AGAIN_M = 0.3;
const AGAIN_COS = Math.cos((0.5 * Math.PI) / 180);
const AGAIN_FRAMES = 20;
/** it looks from where you'll be once the answer is in use, but no further on than this many frames or meters */
const FORESEEN_FRAMES = 20;
const FORESEEN_M = 15;
/** land this little above the water still counts as water (m) */
const SHORE_M = 0.4;
/** distances are kept as 16 bits of their logarithm, up to 2 to the power of this */
const POWERS = 16;
/** a distance (m) as it's kept, before rounding: they're compared like this, as there's no need to work out what they were */
export const kept = (m: number) => (Math.log2(m) / POWERS) * 65535;

/** What was seen from somewhere. */
export class Glance {
  private corner = new THREE.Vector4();
  private inverse: THREE.Matrix4;
  /** the squares from the first to the last with water, each way; null if there are none */
  private wet?: [x0: number, x1: number, y0: number, y1: number] | null;

  /** `seen` has two numbers for each square, from the top left: how far off the farthest thing in it is (`kept`), and one that's odd if water shows there. `view` takes the world to the picture. */
  constructor(
    private seen: Uint16Array,
    private w: number,
    private h: number,
    private view: THREE.Matrix4,
  ) {
    this.inverse = view.clone().invert();
  }

  /**
   * Is all of `box` behind something? `mirrored`: also as water shows it. There you look from as far under the water as you
   * are above it, so what stands in the way, being solid down to the ground, hides all it hides from you, and more.
   */
  hides({ min, max }: THREE.Box3, mirrored = false) {
    const { corner: c } = this;
    let [x0, x1, y0, y1, near] = [Infinity, -Infinity, Infinity, -Infinity, Infinity];
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(this.view);
      // it reaches as far as the camera
      if (c.w < 1) return false;
      const x = c.x / c.w;
      const y = c.y / c.w;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      near = Math.min(near, c.w);
    }
    return this.covers(x0, x1, y0, y1, near, mirrored);
  }

  /** The same for something small for how far off it is, in a fraction of the time: there are thousands of trees to ask about. It may say no where `hides` says yes. */
  hidesFar({ min, max }: THREE.Box3, mirrored = false) {
    const e = this.view.elements;
    const [x, y, z] = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2];
    const [hx, hy, hz] = [max.x - x, max.y - y, max.z - z];
    // how far its middle is across, up and away, and how much further the rest of it reaches at the most
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    const dw = Math.abs(e[3]) * hx + Math.abs(e[7]) * hy + Math.abs(e[11]) * hz;
    const near = w - dw;
    if (near < 1) return false;
    const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const dx = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz;
    const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const dy = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz;
    const least = (at: number) => at / (at < 0 ? near : w + dw);
    const most = (at: number) => at / (at > 0 ? near : w + dw);
    return this.covers(least(cx - dx), most(cx + dx), least(cy - dy), most(cy + dy), near, mirrored);
  }

  /** Is all that was seen in this part of the picture (-1…1 each way) nearer than that? */
  private covers(x0: number, x1: number, y0: number, y1: number, near: number, mirrored: boolean) {
    const { w, h, seen } = this;
    const [left, right] = [Math.floor((x0 / 2 + 0.5) * w) - MOVED[0], Math.floor((x1 / 2 + 0.5) * w) + MOVED[0]];
    const [top, bottom] = [Math.floor((0.5 - y1 / 2) * h) - MOVED[1], Math.floor((0.5 - y0 / 2) * h) + MOVED[1]];
    // what lies beyond the picture is beyond the view too, but water shows what's higher up than you see
    if (mirrored && (top < 0 || bottom >= h)) return false;
    const most = kept((near - BEHIND_M) / BEHIND);
    for (let y = Math.max(0, top); y <= Math.min(h - 1, bottom); y++)
      for (let x = Math.max(0, left); x <= Math.min(w - 1, right); x++) if (seen[(y * w + x) * 2] > most) return false;
    return true;
  }

  /** Where water shows in the view of another camera near there, -1…1 each way; null if none does. */
  waterIn(view: THREE.Matrix4): THREE.Box2 | null {
    const { w, h, corner: c } = this;
    if (this.wet === undefined) this.wet = this.wetSquares();
    if (!this.wet) return null;
    const [x0, x1, y0, y1] = this.wet;
    const out = new THREE.Box2();
    const all = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
    for (const x of [x0 - MOVED[0], x1 + 1 + MOVED[0]])
      for (const y of [y0 - 1 - MOVED[1], y1 + 2 + MOVED[1]]) {
        // the direction it's in, far off, as moving hardly matters there
        c.set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.9999, 1).applyMatrix4(this.inverse).divideScalar(c.w);
        c.w = 1;
        c.applyMatrix4(view);
        if (c.w <= 0) return all;
        out.expandByPoint(new THREE.Vector2(c.x / c.w, c.y / c.w));
      }
    out.intersect(all);
    return out.isEmpty() ? null : out;
  }

  private wetSquares(): Glance['wet'] {
    const { seen, w, h } = this;
    let [x0, x1, y0, y1] = [w, -1, h, -1];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (seen[(y * w + x) * 2 + 1] & 1) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = y;
        }
    return x1 < 0 ? null : [x0, x1, y0, y1];
  }
}

/**
 * Where a camera will be a while from now, going and turning as it is. An answer takes a few frames to come back and is
 * used until the next one does. Fast, and on a phone, that's many meters: too far on for what was seen from where you
 * were to still hold, and then all that's hidden was drawn as well, which made the next answer later still.
 */
export class Foresight {
  private at = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private step = new THREE.Vector3();
  private bend = new THREE.Quaternion();
  private known = false;

  /** Every frame, with where it is now. */
  see(camera: THREE.Camera) {
    const at = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const turn = new THREE.Quaternion().setFromRotationMatrix(camera.matrixWorld);
    this.step.subVectors(at, this.at);
    // put somewhere else altogether, or seen for the first time, it isn't going anywhere
    this.known &&= this.step.length() < STALE_M;
    this.bend.copy(turn).multiply(this.turn.invert());
    this.at.copy(at);
    this.turn.copy(turn);
    if (!this.known) {
      this.step.set(0, 0, 0);
      this.bend.identity();
    }
    this.known = true;
  }

  /** Where it will be after so many frames. */
  after(frames: number, out = new THREE.Matrix4()) {
    const n = Math.min(frames, FORESEEN_FRAMES, FORESEEN_M / Math.max(1e-6, this.step.length()));
    const { x, y, z, w } = this.bend;
    const half = Math.atan2(Math.hypot(x, y, z), Math.abs(w));
    const axis = new THREE.Vector3(x, y, z).multiplyScalar(w < 0 ? -1 : 1).normalize();
    const turn = new THREE.Quaternion().setFromAxisAngle(axis, 2 * half * n).multiply(this.turn);
    return out.compose(this.at.clone().addScaledVector(this.step, n), turn, new THREE.Vector3(1, 1, 1));
  }
}

function upsideDown(seen: Uint16Array, wide: number) {
  const was = seen.slice();
  for (let at = 0; at < was.length; at += wide) seen.set(was.subarray(at, at + wide), was.length - wide - at);
}

function alike(a: Uint16Array, b: Uint16Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export class Hidden {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera();
  private picture = new THREE.RenderTarget(1, 1, { format: THREE.RedFormat, samples: 0 });
  private small = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  private mat = passMaterial();
  private told = { reach: uniform(new THREE.Vector2()), up: uniform(new THREE.Vector3()), eye: uniform(0), level: uniform(0) };
  private size = uniform(new THREE.Vector2(1, 1));
  private waiting = false;
  private gone = false;
  private from = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private last?: Glance;
  private frames = Infinity;
  private foresight = new Foresight();
  /** how many frames the last answer took, and this one has so far */
  private took = 0;
  private since = 0;
  /** where the camera was when it last looked, and which way it faced */
  private asked = { at: new THREE.Vector3(), ahead: new THREE.Vector3() };
  /** what the last answer was, and an older one to write the next into */
  private seen?: Uint16Array;
  private spare?: Uint16Array;
  /** goes up with every new glance */
  version = 0;

  /** `blocks` is what may stand in the way. `answered` is told of every look that comes back: is it the same as the one before, and how far has the camera gone in between (m)? */
  constructor(
    blocks: THREE.Object3D,
    private answered: (same: boolean, movedM: number) => void = () => {},
  ) {
    this.scene.add(blocks);
    this.scene.matrixWorldAutoUpdate = false;
    this.picture.depthTexture = new THREE.DepthTexture(1, 1);
    const depth = texture(this.picture.depthTexture);
    const { reach, up, eye, level } = this.told;
    this.mat.fragmentNode = Fn(() => {
      const corner = ivec2(screenCoordinate.xy).mul(TIMES).toVar();
      const [far, low] = [float(0).toVar(), float(1e6).toVar()];
      for (let i = 0; i < TIMES * TIMES; i++) {
        const p = corner.add(ivec2(i % TIMES, Math.floor(i / TIMES))).toVar();
        const away = perspectiveDepthToViewZ(depth.load(p).r, reach.x, reach.y).negate().toVar();
        const at = vec2(p).add(0.5).div(this.size).mul(2).sub(1).toVar();
        far.assign(max(far, away));
        low.assign(min(low, away.mul(up.x.mul(at.x).sub(up.y.mul(at.y)).add(up.z)).add(eye)));
      }
      // rounded up: rather too far than too near
      const code = ceil(min(log2(max(far, 1)).div(POWERS), 1).mul(65535)).toVar();
      const high = floor(code.div(256)).toVar();
      // the lower half first, as that's how numbers of 16 bits are read back
      return vec4(code.sub(high.mul(256)).div(255), high.div(255), select(low.lessThan(level.add(SHORE_M)), 1, 0), 1);
    })();
  }

  /** What was seen last, if that still says anything about what `camera` sees. */
  glance(camera: THREE.Camera): Glance | undefined {
    if (!this.last) return;
    const at = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    if (at.distanceTo(this.from) > STALE_M || camera.getWorldDirection(at).dot(this.ahead) < STALE_COS) return;
    return this.last;
  }

  /** Before a frame, once the camera is in place: look again, unless the last look isn't back yet. `level` is how high water lies. */
  look(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, level: number | null) {
    this.foresight.see(camera);
    this.since++;
    if (this.waiting || this.gone) return;
    const { asked } = this;
    const now = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const facing = camera.getWorldDirection(new THREE.Vector3());
    if (this.frames++ < AGAIN_FRAMES && now.distanceTo(asked.at) < AGAIN_M && facing.dot(asked.ahead) > AGAIN_COS) return;
    this.frames = this.since = 0;
    asked.at.copy(now);
    asked.ahead.copy(facing);
    const { picture, small, told, camera: wider } = this;
    const [w, h] = [WIDE, Math.max(1, Math.round(WIDE / camera.aspect))];
    if (small.width !== w || small.height !== h) {
      small.setSize(w, h);
      picture.setSize(w * TIMES, h * TIMES);
      this.size.value.set(w * TIMES, h * TIMES);
    }
    // it's in use from when it's back until the next one is: the middle of that
    this.foresight.after(this.took * 1.5, wider.matrixWorld);
    wider.matrixWorldInverse.copy(wider.matrixWorld).invert();
    const from = new THREE.Vector3().setFromMatrixPosition(wider.matrixWorld);
    const ahead = new THREE.Vector3(0, 0, -1).transformDirection(wider.matrixWorld);
    wider.matrixAutoUpdate = wider.matrixWorldAutoUpdate = false;
    wider.coordinateSystem = camera.coordinateSystem;
    [wider.near, wider.far] = [camera.near, camera.far];
    wider.projectionMatrix.copy(camera.projectionMatrix);
    const e = wider.projectionMatrix.elements;
    e[0] /= ROOM;
    e[5] /= ROOM;
    wider.projectionMatrixInverse.copy(wider.projectionMatrix).invert();
    const m = wider.matrixWorld.elements;
    told.reach.value.set(camera.near, camera.far);
    // how much a step ahead goes up, for each bit across and up the picture
    told.up.value.set(m[1] / e[0], m[5] / e[5], -m[9]);
    told.eye.value = m[13];
    told.level.value = level ?? -1e6;
    const view = new THREE.Matrix4().multiplyMatrices(wider.projectionMatrix, wider.matrixWorldInverse);

    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(picture);
    renderer.render(this.scene, wider);
    renderer.setRenderTarget(was);
    drawPass(renderer, this.mat, small);
    this.waiting = true;
    // WebGL counts rows from the bottom
    const flipped = camera.coordinateSystem !== THREE.WebGPUCoordinateSystem;
    this.read(renderer, w, h)
      .then((seen) => {
        if (this.gone) return;
        this.took = this.since;
        if (flipped) upsideDown(seen, w * 2);
        this.answered(!!this.seen && alike(seen, this.seen), from.distanceTo(this.from));
        [this.spare, this.seen] = [this.seen, seen];
        this.last = new Glance(seen, w, h, view);
        this.from.copy(from);
        this.ahead.copy(ahead);
        this.version++;
      })
      // the graphics card was lost
      .catch(() => {})
      .finally(() => (this.waiting = false));
  }

  /** The small picture, two numbers for each of its pixels. three.js would make a buffer for it every time. */
  private async read(renderer: THREE.WebGPURenderer, w: number, h: number): Promise<Uint16Array> {
    const backend = renderer.backend as unknown as { device?: GPUDevice; get(o: object): { texture: GPUTexture } };
    if (!backend.device) {
      const { buffer, byteOffset, length } = (await renderer.readRenderTargetPixelsAsync(this.small, 0, 0, w, h)) as Uint8Array;
      return new Uint16Array(buffer, byteOffset, length / 2);
    }
    const { device } = backend;
    // rows start at multiples of this
    const row = Math.ceil((w * 4) / 256) * 256;
    if (this.buffer?.size !== row * h) {
      this.buffer?.destroy();
      this.buffer = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    }
    const { buffer } = this;
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: backend.get(this.small.texture).texture }, { buffer, bytesPerRow: row }, [w, h]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const all = new Uint16Array(buffer.getMappedRange());
    const out = this.spare?.length === all.length ? this.spare : new Uint16Array(all.length);
    out.set(all);
    buffer.unmap();
    return out;
  }
  private buffer?: GPUBuffer;

  dispose() {
    this.gone = true;
    this.buffer?.destroy();
    this.last = undefined;
    this.picture.depthTexture?.dispose();
    for (const x of [this.picture, this.small, this.mat]) x.dispose();
  }
}
