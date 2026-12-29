/**
 * three.js's renderer, with what we change in it. Whatever leans on parts of it that it keeps to itself is here, in
 * handover.ts, blocks.ts, sunShadow.ts or ../fastArrays.ts, as of 0.188: look there first when a newer three.js breaks
 * something, which everyRoute.test.ts would tell.
 */
import * as THREE from 'three/webgpu';
import { Blocks, type Backend as BlocksBackend } from './blocks';
import { Handover, type Backend } from './handover';
import { KINDS } from './shaders';

/** Make one that draws materials with our changes (shaders.ts), and recorded scenery (scenery.ts) well. `start` it before use. */
export function makeRenderer(how: ConstructorParameters<typeof THREE.WebGPURenderer>[0]) {
  const renderer = new THREE.WebGPURenderer(how);
  const { library } = renderer as unknown as { library: { materialNodes: Map<string, unknown> } };
  for (const [type, kind] of Object.entries(KINDS)) library.materialNodes.set(type, kind);
  playBundles(renderer);
  dropSamples(renderer);
  return renderer;
}

/**
 * Where edges are smoothed as they're drawn, there are four samples for each pixel. three.js has the graphics card write
 * them all to memory, for when more is to be drawn on top later. It never is, so a card that can needn't.
 */
function dropSamples(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { _getFrameBufferTarget: get } = inside;
  inside._getFrameBufferTarget = function () {
    const picture = get.call(this);
    return picture && Object.assign(picture, { storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false });
  };
}

/** what's ready within this long of each other is recorded together (ms) */
const TOGETHER_MS = 150;

/**
 * The first time a device sees a new kind of thing, its graphics card has to work out how to draw it, which can take a
 * few tenths of a second. three.js waits for that, so the picture stood still each time one came into view. This has it
 * done on the side instead, several at once, and what isn't ready is left out until it is. That's hardly ever seen:
 * things come into view far off.
 */
export class Later {
  /** while it's off, a thing is waited for: when what's on the screen already is about to be drawn another way */
  on = true;
  private making = 0;
  private done = false;
  private at = 0;
  /** the recorded scenery with something left out */
  private lacking = new Set<Recorded>();

  /** `renderer` has been started. */
  constructor(renderer: THREE.WebGPURenderer) {
    const inside = renderer as unknown as Inside;
    if (!inside.backend.isWebGPUBackend) return;
    const { _pipelines: pipelines } = inside;
    pipelines.updateForRender = (o) => {
      // a picture worked out from others covers all of it (passes.ts)
      if (!this.on || (o.object as THREE.QuadMesh).isQuadMesh) return void pipelines.getForRender(o);
      const made: Promise<void>[] = [];
      pipelines.getForRender(o, made);
      for (const p of made) {
        this.making++;
        p.then(() => {
          this.making--;
          this.done = true;
        });
      }
    };
    inside.recorded = (data, version) => {
      // three.js would record it again for every picture until it's all there
      if (data.version !== -1) return;
      data.version = version;
      this.lacking.add(data);
    };
  }

  /** Before each frame: have what's ready by now drawn. Recording takes a moment too, so what comes one after another waits a little. */
  update(now = performance.now()) {
    if (!this.done || (this.making && now - this.at < TOGETHER_MS)) return;
    this.at = now;
    this.done = false;
    for (const data of this.lacking) data.version = -1;
    this.lacking.clear();
  }

  /** is everything drawn that should be? */
  get ready() {
    return !this.making && !this.done;
  }
}

/** Get hold of the graphics card, by way of WebGL 2 where there's no WebGPU. `shared`: with a connection that's another renderer's (card.ts), which goes on hearing about its errors. */
export async function start(renderer: THREE.WebGPURenderer, shared?: GPUDevice) {
  const hears = shared?.onuncapturederror;
  await renderer.init();
  if (shared) shared.onuncapturederror = hears ?? null;
  tellLost(renderer);
  tellSent(renderer);
  sendTogether(renderer);
}

/** Have whole frames handed over at once, and what's recorded lie together on the graphics card. Only WebGPU can. */
export function gather(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { backend } = inside;
  if (!backend.isWebGPUBackend) return;
  return new Handover(backend, new Blocks(backend, () => inside._currentRenderBundle !== null));
}

/**
 * three.js says nothing when the reason a graphics card is gone is that it was destroyed, as only a page itself would do
 * that. But Safari gives that reason too when it takes one away, and after that it tells of no more errors.
 */
function tellLost(renderer: THREE.WebGPURenderer) {
  const { device } = renderer.backend as unknown as { device?: GPUDevice };
  void device?.lost.then((info) => {
    if (info.reason === 'destroyed') renderer.onDeviceLost({ api: 'WebGPU', message: info.message || 'Unknown reason', reason: info.reason, originalEvent: info });
  });
}

/** Have three.js say when the graphics card has been given an attribute, as its older renderer did: see `slim`. */
function tellSent(renderer: THREE.WebGPURenderer) {
  const backend = renderer.backend as unknown as { createAttribute(a: THREE.BufferAttribute): void };
  const { createAttribute } = backend;
  backend.createAttribute = function (a) {
    createAttribute.call(this, a);
    a.onUploadCallback?.();
  };
}

interface Uniforms {
  buffer: Float32Array;
  updateRanges: { start: number; count: number }[];
}
/** Send what has changed of a shader's numbers at once: three.js sends each by itself, up to twenty times for a single shader. */
function sendTogether(renderer: THREE.WebGPURenderer) {
  const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean; device: GPUDevice; get(o: object): { buffer: GPUBuffer }; updateBinding(b: Uniforms): void };
  if (!backend.isWebGPUBackend) return;
  const { updateBinding } = backend;
  backend.updateBinding = function (b) {
    const { buffer, updateRanges: changed } = b;
    if (changed.length < 2 || !ArrayBuffer.isView(buffer)) return updateBinding.call(this, b);
    // they're in order
    const [{ start }, last] = [changed[0], changed[changed.length - 1]];
    this.device.queue.writeBuffer(this.get(b).buffer, start * buffer.BYTES_PER_ELEMENT, buffer as Float32Array<ArrayBuffer>, start, last.start + last.count - start);
  };
}

interface Pass {
  renderBundles: GPURenderBundle[];
  currentPass: GPURenderPassEncoder;
  currentSets: object;
}
interface Drawn {
  camera: THREE.Camera;
  getNodeBuilderState(): object;
}
interface Recorded {
  version: number;
  renderObjects: Drawn[];
}
interface Bundle {
  bundleGroup: THREE.BundleGroup;
  camera: THREE.Camera;
}
/** the parts of three.js's renderer that it keeps to itself */
interface Inside {
  /** what the scene is drawn into on its way to the page, if it has to be */
  _getFrameBufferTarget(): THREE.RenderTarget | null;
  _renderBundles(...a: unknown[]): void;
  _renderBundle(b: Bundle, ...a: unknown[]): void;
  /** ours: some scenery was just recorded, at this version of it */
  recorded?(data: Recorded, version: number): void;
  _bundleNeedsUpdate(g: THREE.BundleGroup, data: object): boolean;
  _bundles: { get(g: THREE.BundleGroup, camera: THREE.Camera, context: object): object };
  _currentRenderContext: object;
  /** what's being recorded, if anything is */
  _currentRenderBundle: object | null;
  _pipelines: { updateForRender(o: { object: THREE.Object3D }): void; getForRender(o: { object: THREE.Object3D }, making?: Promise<void>[]): void };
  backend: Backend & BlocksBackend & { get(o: object): object; addBundle(context: object, bundle: object): void; isWebGPUBackend?: boolean };
}

/** Three things about how three.js plays back recorded scenery (scenery.ts), as of 0.188. */
function playBundles(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { _renderBundle: play, _renderBundles: playAll } = inside;
  /** the shaders asked about so far for this picture */
  let asked = new Set<object>();
  inside._renderBundle = function (bundle, ...a) {
    const { bundleGroup, camera } = bundle;
    const recording = this._bundles.get(bundleGroup, camera, this._currentRenderContext);
    const data = this.backend.get(recording) as Recorded;
    if (this._bundleNeedsUpdate(bundleGroup, data)) {
      play.call(this, bundle, ...a);
      const seen = new Set<object>();
      data.renderObjects = data.renderObjects.filter((o) => !seen.has(o.getNodeBuilderState()) && seen.add(o.getNodeBuilderState()));
      return this.recorded?.(data, bundleGroup.version);
    }
    // it asks everything in there whether it has changed. Nothing has, but for what's the same for all that share a
    // shader (see `shared` in tsl.ts), so one of each will do, for all the scenery in the picture
    const all = data.renderObjects;
    let some: Drawn[] | undefined;
    for (const o of all) {
      const shader = o.getNodeBuilderState();
      if (asked.has(shader)) continue;
      asked.add(shader);
      // the pictures of the sun's shadows share what it keeps about each thing, which says it was last drawn from the other's camera
      o.camera = camera;
      (some ??= []).push(o);
    }
    if (!some) return this.backend.addBundle(this._currentRenderContext, recording);
    data.renderObjects = some;
    play.call(this, bundle, ...a);
    data.renderObjects = all;
  };
  // It puts them at the end of a picture, so what's see-through would be painted over: play them straight away
  inside._renderBundles = function (...a) {
    // drawing one picture may take another, such as of the shadows
    const others = asked;
    asked = new Set();
    playAll.apply(this, a);
    asked = others;
    if (!this.backend.isWebGPUBackend) return;
    const pass = this.backend.get(this._currentRenderContext) as Pass;
    pass.currentPass.executeBundles(pass.renderBundles);
    pass.renderBundles = [];
    // that leaves nothing set
    pass.currentSets = { attributes: {}, bindingGroups: [], pipeline: null, index: null };
  };
}
