/**
 * Clouds with depth to them: a layer of air hundreds of meters thick, high over the route, filled with billows. Every
 * pixel of the sky looks through it in steps, adding up how much cloud is in the way and how much sun gets to it. They
 * have undersides, tops and a side in the sun, and slide past each other as you ride under them.
 *
 * They're drawn into a small picture first (see `Clouds.draw`), which the sky then lays over itself (sky.ts): clouds are
 * soft, so nothing shows, and it costs a fraction as much.
 */
import * as THREE from 'three/webgpu';
import { rng } from './kit';
import { drawPass, passMaterial } from './passes';
import type { Quality } from './quality';
import { acos, Break, clamp, degrees, distance, dot, exp, float, Fn, If, int, ivec2, Loop, mat3, max, min, normalize, screenCoordinate, screenUV, select, smoothstep, texture, texture3D, uniform, vec2, vec3, vec4, type Val } from './tsl';

/** how high over the lowest point of the road the clouds' undersides are, and from there to the highest tops (m) */
export const CLOUD_BASE_M = 700;
const THICK_M = 620;
/** none are drawn further off than this: they're lost in the haze (m) */
const FAR_M = 15000;

/** how tall the picture of them is (px), how many steps are taken through the layer, and whether the billows have finer ones on them */
const DETAIL: Record<Quality, { px: number; steps: number; finest: boolean }> = {
  ultra: { px: 540, steps: 32, finest: true },
  high: { px: 450, steps: 28, finest: false },
  low: { px: 270, steps: 16, finest: false },
};

/** Where they gather, as they do over a mountain: all round a spot (m), up to `near` from it, and fewer from there on till `far`. How much more of the sky do they cover there? */
export interface Gathering {
  x: number;
  z: number;
  near: number;
  far: number;
  more: number;
}

/** how thick the clouds are at a place, for the shaders that need to know */
export interface CloudSource {
  /** at p, 0…1, and how far out of the creases that is, 0…1; `fine`: 1 with the small billows too, 2 with the finest as well */
  cloudAt: (p: Val, cover: Val, time: Val, fine: 0 | 1 | Val) => Val;
  /** how much of the sky they cover over a spot (x and z), 0…1; `gathered`: with how much of what gathers there */
  coverAt: (at: Val, gathered?: number) => Val;
  /** how high their undersides are, and how thick the layer is (m) */
  base: number;
  thick: number;
}

function cloudShader(noise: THREE.Data3DTexture, base: number): CloudSource['cloudAt'] {
  const at = (p: Val): Val => texture3D(noise, p, 0).r;
  const heapAt = Fn(([p, cover, time]: Val[]) => {
    const h = p.y.sub(base).div(THICK_M).toVar();
    const q = p.add(vec3(11, 0, 4).mul(time)).toVar();
    // where there are clouds at all: heaps a kilometer or two across, the biggest also the tallest
    const heap = smoothstep(cover.negate().add(0.86), cover.negate().add(1.22), at(vec3(q.x, q.z, 0).div(9000).add(vec3(0, 0, 0.37)))).toVar();
    const top = heap.mul(0.7).add(0.3).toVar();
    // flat underneath, and rounded off on top
    const shape = heap.mul(smoothstep(0, 0.07, h)).mul(smoothstep(top.mul(0.35), top, h).oneMinus());
    return select(h.lessThan(0).or(h.greaterThan(1)), 0, shape);
  });
  const billows = (fine: 0 | 1 | Val) =>
    Fn(([p, cover, time]: Val[]) => {
      const shape = heapAt(p, cover, time).toVar();
      const out = vec2(0, 0.5).toVar();
      If(shape.greaterThan(0), () => {
        const q = p.add(vec3(11, 0, 4).mul(time)).toVar();
        // the billows rise slowly through it, so it never keeps its shape
        const n = at(q.sub(vec3(0, 3, 0).mul(time)).div(2300)).toVar();
        const d = n.sub(1).add(shape.mul(1.15)).toVar();
        if (fine !== 0)
          If(d.greaterThan(-0.12), () => {
            const small = at(q.sub(vec3(5, 7, 0).mul(time)).div(740)).toVar();
            out.y.assign(n.mul(0.45).add(small.mul(0.55)));
            d.subAssign(small.oneMinus().mul(0.34).mul(shape.mul(0.45).oneMinus()));
            if (fine !== 1)
              If(fine.greaterThan(0.5).and(d.greaterThan(-0.05)), () => {
                const finest = at(q.zyx.sub(vec3(0, 9, 4).mul(time)).div(270)).toVar();
                out.y.assign(out.y.mul(0.72).add(finest.mul(0.28)));
                d.subAssign(finest.oneMinus().mul(0.13));
              });
          });
        out.x.assign(clamp(d.mul(4.5), 0, 1));
      });
      return out;
    });
  const made = new Map<unknown, Val>();
  return (p, cover, time, fine) => {
    if (!made.has(fine)) made.set(fine, billows(fine));
    return made.get(fine)(p, cover, time);
  };
}

const N = 64;
let billows: Uint8Array<ArrayBuffer> | undefined;

/**
 * A block of billows, N³ from 0 to 255, that repeats every way without a seam: round lumps with creases between them,
 * and smaller lumps on those. The same for every sky, so it's only worked out once.
 */
export function cloudNoise() {
  if (billows) return billows;
  const rand = rng(41);
  const sum = new Float32Array(N ** 3);
  for (const [cells, share] of [[4, 0.6], [8, 0.28], [16, 0.12]]) {
    // one point somewhere in every cell: a lump is highest at its point, and lowest halfway to the next
    const at = Float32Array.from({ length: cells ** 3 * 3 }, rand);
    const size = N / cells;
    const near = new Float32Array(27 * 3);
    for (let cell = 0; cell < cells ** 3; cell++) {
      const cx = cell % cells;
      const cy = Math.floor(cell / cells) % cells;
      const cz = Math.floor(cell / cells / cells);
      // the points in this cell and the ones around it, from this one's corner
      for (let n = 0; n < 27; n++) {
        const i = (n % 3) - 1;
        const j = (Math.floor(n / 3) % 3) - 1;
        const k = Math.floor(n / 9) - 1;
        const c = (((cz + k + cells) % cells) * cells * cells + ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 3;
        near[n * 3] = i + at[c];
        near[n * 3 + 1] = j + at[c + 1];
        near[n * 3 + 2] = k + at[c + 2];
      }
      for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            let best = 1;
            for (let n = 0; n < 81; n += 3) {
              const dx = near[n] - x / size;
              const dy = near[n + 1] - y / size;
              const dz = near[n + 2] - z / size;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < best) best = d;
            }
            sum[((cz * size + z) * N + cy * size + y) * N + cx * size + x] += share * (1 - Math.sqrt(best));
          }
    }
  }
  let [lo, hi] = [1, 0];
  for (let i = 0; i < sum.length; i++) {
    lo = Math.min(lo, sum[i]);
    hi = Math.max(hi, sum[i]);
  }
  return (billows = Uint8Array.from(sum, (v) => ((v - lo) / (hi - lo)) * 255));
}

/** the picture the water reflects is this simple */
const MIRRORED = { px: 180, steps: 16 };

/**
 * The view's picture does for this many frames: the clouds are so far up, and drift so slowly, that they'd move by less
 * than a pixel of it. The sky looks them up in it by direction, and it's this much wider than the view, for turning.
 */
const LASTS = 8;
const SPARE = 0.08;
/** but no longer than for a move this far (m), or after this long (s) */
const MOVES_M = 20;
const LASTS_SEC = 0.5;

/** The clouds as one camera sees them. */
export class CloudView {
  /** how lit the cloud is, how far off (0…1 = FAR_M), and how much of the sky behind it it hides; the first two × the last. It's half a pixel up and to the right of where it should be, each way */
  readonly picture = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  readonly raw = new THREE.RenderTarget(1, 1, { depthBuffer: false });
  /** from a direction to a place in the picture, -1…1 */
  readonly from = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private time = 0;
  /** how many more frames it's good for */
  private left = 0;

  /** Does it still do for this camera, `time` seconds into the ride? Ask once a frame. */
  does(camera: THREE.PerspectiveCamera, time: number) {
    if (this.left-- <= 0 || this.eye.distanceTo(camera.position) > MOVES_M || Math.abs(time - this.time) > LASTS_SEC) return false;
    // all of the view is in it if the corners are
    const p = new THREE.Vector4();
    return [-1, 1].every((x) => [-1, 1].every((y) => {
      p.set(x, y, 1, 1).applyMatrix4(camera.projectionMatrixInverse).setW(0).applyMatrix4(camera.matrixWorld).applyMatrix4(this.from);
      return p.w > 0 && Math.abs(p.x) <= p.w && Math.abs(p.y) <= p.w;
    }));
  }

  /** It's being drawn for this camera, so much wider than what that sees. */
  aim(camera: THREE.PerspectiveCamera, time: number, spare: number) {
    this.from.extractRotation(camera.matrixWorld).transpose().premultiply(camera.projectionMatrix);
    this.from.premultiply(new THREE.Matrix4().makeScale(1 / (1 + spare), 1 / (1 + spare), 1));
    this.eye.copy(camera.position);
    [this.time, this.left] = [time, LASTS - 1];
  }

  /** Draw it again next time. */
  reset() {
    this.left = 0;
  }

  dispose() {
    this.picture.dispose();
    this.raw.dispose();
  }
}

export class Clouds {
  private view = new CloudView();
  private mirrored?: CloudView;
  private noise = new THREE.Data3DTexture(cloudNoise(), N, N, N);
  private detail = DETAIL.high;
  private mat = passMaterial();
  private smooth = passMaterial();
  private size = new THREE.Vector2();
  private uniforms = { steps: uniform(1, 'int'), wider: uniform(1), finest: uniform(0), time: uniform(0), eye: uniform(new THREE.Vector3()), unproject: uniform(new THREE.Matrix4()), turn: uniform(new THREE.Matrix4()) };
  private rawAt: Val;
  /** for drawing their shadows (cloudShadow.ts) */
  readonly source: CloudSource;

  constructor(cover: number, sun: THREE.Vector3, lowestY: number, quality: Quality, gather?: Gathering) {
    this.noise.format = THREE.RedFormat;
    this.noise.minFilter = this.noise.magFilter = THREE.LinearFilter;
    this.noise.wrapS = this.noise.wrapT = this.noise.wrapR = THREE.RepeatWrapping;
    this.noise.unpackAlignment = 1;
    this.noise.needsUpdate = true;
    const base = lowestY + CLOUD_BASE_M;
    const cloudAt = cloudShader(this.noise, base);
    const coverAt = (at: Val, gathered = 1): Val => (gather ? smoothstep(gather.near, gather.far, distance(at, vec2(gather.x, gather.z))).oneMinus().mul(gather.more * gathered).add(cover) : float(cover));
    this.source = { cloudAt, coverAt, base, thick: THICK_M };
    const { steps, wider, finest, time, eye, unproject, turn } = this.uniforms;
    const sunDir = vec3(sun.x, sun.y, sun.z);
    this.mat.fragmentNode = Fn(() => {
      const ahead = unproject.mul(vec4(screenUV.x.mul(2).sub(1).mul(wider), screenUV.y.mul(-2).add(1).mul(wider), 1, 1)).xyz;
      const dir = normalize(mat3(turn).mul(ahead)).toVar();
      const up = max(dir.y, 0.001).toVar();
      const from = float(base).sub(eye.y).div(up).toVar();
      const to = min(from.add(float(THICK_M).div(up)), FAR_M).toVar();
      const [clear, lit, far] = [float(1).toVar(), float(0).toVar(), float(0).toVar()];
      If(dir.y.greaterThanEqual(0.02).and(from.lessThan(to)), () => {
        // they part round the sun, so it always shows
        const off = degrees(acos(clamp(dot(dir, sunDir), -1, 1))).toVar();
        const gap = exp(off.mul(off).div(-90)).mul(0.34).toVar();
        // each pixel of a four by four square starts a little further on, and they're smoothed over just that square afterward
        const at = ivec2(screenCoordinate.xy).bitAnd(ivec2(3)).toVar();
        const x = at.x.bitXor(at.y).toVar();
        const order = x.bitAnd(int(1)).shiftLeft(int(3)).bitOr(at.y.bitAnd(int(1)).shiftLeft(int(2))).bitOr(x.bitAnd(int(2))).bitOr(at.y.bitAnd(int(2)).shiftRight(int(1)));
        const stride = to.sub(from).div(float(steps)).toVar();
        const t = from.add(stride.mul(float(order).add(0.5)).div(16)).toVar();
        Loop({ start: int(0), end: steps, type: 'int' }, () => {
          const p = eye.add(dir.mul(t)).toVar();
          const here = coverAt(p.xz).sub(gap).toVar();
          const d = cloudAt(p, here, time, finest).toVar();
          If(d.x.greaterThan(0), () => {
            const round = smoothstep(0.3, 0.78, d.y).toVar();
            // how much cloud the sun shines through to get here
            const toward = (m: number, fine: 0 | Val) => cloudAt(p.add(sunDir.mul(m)), here, time, fine).x;
            const over = toward(45, finest).mul(60).add(toward(130, 0).mul(110)).add(toward(300, 0).mul(190)).toVar();
            const h = p.y.sub(base).div(THICK_M);
            // some goes straight through, some soaks in deep; and the sky lights it from all around, more so higher up
            // and out of the creases
            const light = exp(over.mul(-0.013)).mul(0.5).add(exp(over.mul(-0.0035)).mul(0.3)).add(smoothstep(0, 0.8, h).mul(0.3).add(0.08).mul(round)).mul(round.mul(0.44).add(0.62));
            const hides = exp(d.x.negate().mul(min(stride, 160)).mul(0.02)).oneMinus().toVar();
            lit.addAssign(clear.mul(hides).mul(min(light, 1)));
            far.addAssign(clear.mul(hides).mul(t).div(FAR_M));
            clear.mulAssign(hides.oneMinus());
            If(clear.lessThan(0.02), () => void Break());
          });
          t.addAssign(stride);
        });
      });
      return vec4(lit, far, 0, clear.oneMinus());
    })();
    // the mean of exactly four by four pixels: four reads, each from the corner where four meet
    this.rawAt = texture(this.view.raw.texture);
    const at = screenCoordinate.xy.add(0.5);
    const read = (x: number, y: number) => this.rawAt.sample(at.add(vec2(x, y)).div(vec2(this.rawAt.size(0))));
    this.smooth.fragmentNode = read(1, 1).add(read(-1, 1)).add(read(1, -1)).add(read(-1, -1)).mul(0.25);
    this.setQuality(quality);
  }

  /** Something's changed: draw them again with the next frame. */
  reset() {
    this.view.reset();
  }

  setQuality(q: Quality) {
    this.reset();
    this.detail = DETAIL[q];
    this.uniforms.finest.value = this.detail.finest ? 1 : 0;
  }

  /**
   * Draw the clouds as this camera sees them, unless the last picture still does, and get the picture; before the scene,
   * which shows it. `mirrored`: for the reflection in the water, which has a picture of its own, a new one each time.
   */
  draw(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, time: number, mirrored = false) {
    const view = mirrored ? (this.mirrored ??= new CloudView()) : this.view;
    const { raw, picture } = view;
    const { px, steps } = mirrored ? MIRRORED : this.detail;
    const spare = mirrored ? 0 : SPARE;
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    const h = Math.max(1, Math.round(Math.min(px, y / 2) * (1 + spare)));
    const w = Math.max(1, Math.round((h * x) / Math.max(1, y)));
    camera.updateMatrixWorld();
    if (!mirrored && raw.width === w && raw.height === h && view.does(camera, time)) return view;
    raw.setSize(w, h);
    picture.setSize(w, h);
    view.aim(camera, time, spare);
    const u = this.uniforms;
    u.steps.value = steps;
    u.wider.value = 1 + spare;
    u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    u.unproject.value.copy(camera.projectionMatrixInverse);
    u.turn.value.copy(camera.matrixWorld);
    u.time.value = time;
    this.rawAt.value = raw.texture;
    drawPass(renderer, this.mat, raw);
    drawPass(renderer, this.smooth, picture);
    return view;
  }

  dispose() {
    this.view.dispose();
    this.mirrored?.dispose();
    this.noise.dispose();
    this.mat.dispose();
    this.smooth.dispose();
  }
}
