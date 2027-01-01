/**
 * three.js's renderer, with what we change in it. Whatever leans on parts of it that it keeps to itself is here, in
 * again.ts, handover.ts, blocks.ts, texts.ts, sunShadow.ts or ../fastArrays.ts, as of 0.188: look there first when a newer three.js breaks
 * something, which everyRoute.test.ts would tell.
 */
import * as THREE from 'three/webgpu';
import { Again } from './again';
import { Tape, type Batch, type Still } from './batches';
import { Blocks, type Backend as BlocksBackend } from './blocks';
import { openCard } from './card';
import { Handover, type Backend, type Picture, type Several } from './handover';
import type { Known } from './known';
import { agains } from './passes';
import { KINDS } from './shaders';
import { sameTexts } from './texts';

/** Make one that draws materials with our changes (shaders.ts). `start` it before use. */
export function makeRenderer(how: ConstructorParameters<typeof THREE.WebGPURenderer>[0]) {
  const renderer = new THREE.WebGPURenderer(how);
  const { library } = renderer as unknown as { library: { materialNodes: Map<string, unknown> } };
  for (const [type, kind] of Object.entries(KINDS)) library.materialNodes.set(type, kind);
  // or it would go over to WebGL 2 where there's no WebGPU, which can't do most of this
  (renderer as unknown as Inside)._getFallback = null;
  saveRoom(renderer);
  return renderer;
}

/**
 * A scene is drawn into a picture first, and that's put on the canvas. Only the first has to know how far off everything is,
 * but three.js has the canvas keep that too, for nothing. And where edges are smoothed as they're drawn, there are four
 * samples for each pixel. It has the graphics card write them all to memory, for when more is to be drawn on top later. It
 * never is, so a card that can needn't.
 */
function saveRoom(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { _getFrameBufferTarget: get } = inside;
  const { depth } = renderer;
  renderer.depth = false;
  inside._getFrameBufferTarget = function () {
    const picture = get.call(this);
    return picture && Object.assign(picture, { depthBuffer: depth, storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false });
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
  /** what's been recorded of the scenery while it wasn't ready, so it's left out */
  private lacking = new Set<Recorded>();

  /** `renderer` has been started. */
  constructor(renderer: THREE.WebGPURenderer) {
    const inside = renderer as unknown as Inside;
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

/**
 * The same for a picture that can wait, though the page can't (portrait.ts). `renderer` has been started. Draws what's
 * ready, and says what isn't: each of those resolves once it is. Safari would have the page stand still for as long as the
 * graphics card works on one that's asked for at once, as soon as there's anything else to ask of it.
 */
export function unhurried(renderer: THREE.WebGPURenderer, known: Known) {
  const inside = renderer as unknown as Inside;
  const { _pipelines: pipelines, backend } = inside;
  const making = new Map<object, Promise<unknown>>();
  const missing = new Set<Promise<unknown>>();
  pipelines.updateForRender = (o) => {
    const made: Promise<void>[] = [];
    const way = pipelines.getForRender(o, made);
    if (made.length) {
      if (known.there) (backend.get(way) as { pipeline?: GPURenderPipeline }).pipeline = known.there;
      else making.set(way, Promise.all(made).then(() => making.delete(way)));
    }
    const still = making.get(way);
    if (still) missing.add(still);
  };
  // the last step puts it on the canvas: what's there is better than one with something missing
  const { _renderOutput: put } = inside;
  inside._renderOutput = function (drawn) {
    if (!missing.size) put.call(this, drawn);
  };
  return (scene: THREE.Scene, camera: THREE.Camera) => {
    missing.clear();
    renderer.render(scene, camera);
    return [...missing];
  };
}

/** Get hold of the graphics card, and say which. Whatever goes wrong there is for the `ride` to hear, so that isn't told to the portraits. */
export async function start(renderer: THREE.WebGPURenderer, ride = true) {
  const card = await openCard();
  const { device, hear } = card;
  // it was lost since the canvas was made, and now there's another
  if (!card.fits(renderer.domElement)) throw new Error('That canvas is for another graphics card');
  // or three.js would get one of its own
  (renderer.backend as unknown as { parameters: { device: GPUDevice } }).parameters.device = device;
  await renderer.init();
  // three.js would ask for every refresh of the page from its first picture on, to know when another frame begins. Whoever draws says so instead (updateFrame), and a page where nothing moves can rest
  renderer.frameAutoUpdate = false;
  (renderer as unknown as Inside)._animation.start = () => {};
  renderer.updateFrame();
  const errors = device.onuncapturederror;
  if (ride) card.errors = errors;
  device.onuncapturederror = card.errors;
  const lost = ({ message, reason }: GPUDeviceLostInfo) => renderer.onDeviceLost({ api: 'WebGPU', message: message || 'Unknown reason', reason, originalEvent: null });
  hear.add(lost);
  const { dispose } = renderer;
  renderer.dispose = function () {
    hear.delete(lost);
    if (card.errors === errors) device.onuncapturederror = card.errors = null;
    return dispose.call(this);
  };
  tellSent(renderer);
  sendTogether(renderer);
  keepNoSteps(renderer);
  sameTexts(renderer, ride);
  return card;
}

/** Give back what pictures are drawn on before they're put on their canvas: that takes ten times as much as the canvas does. For the next picture it's made again. */
export function giveBack(renderer: THREE.WebGPURenderer) {
  for (const t of (renderer as unknown as Inside)._frameBufferTargets.values()) t.dispose();
}

/** what three.js asks a material for its color with, or for whatever else shaders want of it. Each keeps the last one it asked, and through that all of a world */
interface Asker {
  reference: object | null;
}
const askers = new Set<Asker>();
const all = THREE.MaterialNode.prototype as unknown as { getCache(property: string, type: string): Asker };
const { getCache } = all;
all.getCache = function (property, type) {
  const asker = getCache.call(this, property, type);
  askers.add(asker);
  return asker;
};
/** Nothing that has been drawn is remembered. */
export function forgetDrawn() {
  for (const a of askers) a.reference = null;
}

/** Have whole frames handed over at once, and the still scenery drawn our way. */
export function gather(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { backend } = inside;
  const blocks = new Blocks(backend, () => inside._currentRenderBundle !== null);
  playBatches(renderer, blocks.told);
  drawSeveral(inside);
  letGoOfTextures(inside);
  const handover = new Handover(backend, blocks);
  agains.set(renderer, new Again(renderer, handover));
  return handover;
}

/** Of what says so (`userData.several`), draw those parts, and not all of it: three.js sees to all it needs. */
function drawSeveral({ backend }: Inside) {
  const { draw } = backend;
  backend.draw = function (o, info) {
    const { several } = o.object.userData as { several?: Several };
    const { currentPass: picture } = this.get(o.context) as Pass;
    const had = picture.length;
    draw.call(this, o, info);
    if (several && picture.length > had) picture.instead(several);
  };
}

/** Have three.js no longer mention a texture that's thrown away: there's no more room for others as long as it does. */
function letGoOfTextures({ _textures: textures, backend }: Inside) {
  const { _destroyTexture } = textures;
  textures._destroyTexture = function (t) {
    const mentions = this.has(t) ? this.get(t).bindGroups : undefined;
    _destroyTexture.call(this, t);
    // it makes them anew before it draws with them again
    mentions?.forEach((g) => delete (backend.get(g) as { group?: GPUBindGroup }).group);
  };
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

interface Shrinking {
  generateMipmaps(t: GPUTexture, ...more: unknown[]): void;
  get(t: GPUTexture): { layers?: object };
}
/**
 * What three.js makes the smaller sizes of a picture with isn't kept: that takes the graphics card 40 KB for each of them, and
 * has it keep the picture long after that was let go of. Hardly any is ever made anew.
 */
function keepNoSteps(renderer: THREE.WebGPURenderer) {
  const shrinking = (renderer.backend as unknown as { textureUtils: { _getPassUtils(): Shrinking } }).textureUtils._getPassUtils();
  const { generateMipmaps } = shrinking;
  shrinking.generateMipmaps = function (t, ...more) {
    generateMipmaps.call(this, t, ...more);
    delete this.get(t).layers;
  };
}

interface Uniforms {
  buffer: Float32Array;
  updateRanges: { start: number; count: number }[];
}
/** Send what has changed of a shader's numbers at once: three.js sends each by itself, up to twenty times for a single shader. */
function sendTogether(renderer: THREE.WebGPURenderer) {
  const backend = renderer.backend as unknown as { device: GPUDevice; get(o: object): { buffer: GPUBuffer }; updateBinding(b: Uniforms): void };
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
  currentPass: Picture;
  currentSets: object;
}
/** something in a shader that's to be worked out again now and then */
interface Changing {
  getUpdateType(): string;
}
/** numbers that go to the graphics card together */
interface Numbers extends Uniforms {
  isNodeUniformsGroup?: boolean;
  isNodeUniformBuffer?: boolean;
  groupNode: { shared: boolean };
  /** take over what has changed: has anything? */
  update(): boolean;
  clearUpdateRanges(): void;
}
/** what three.js keeps for a thing in a kind of picture */
interface Drawn {
  object: THREE.Mesh;
  context: object;
  /** what's the same for all that share its shader */
  getNodeBuilderState(): { updateNodes: Changing[]; updateBeforeNodes: Changing[]; updateAfterNodes: Changing[] };
  getBindings(): { bindings: Numbers[] }[];
}
/** three.js has its nodes find out here who they're worked out for */
interface Frame {
  updateNode(n: Changing): void;
  updateBeforeNode(n: Changing): void;
  updateAfterNode(n: Changing): void;
}
interface Recorded {
  version: number;
}
/** the parts of three.js's renderer that it keeps to itself */
interface Inside {
  /** asks for one refresh of the page after the other, once it's started */
  _animation: { start(): void };
  /** makes what draws instead when WebGPU won't start */
  _getFallback: (() => object) | null;
  /** what the scene is drawn into on its way to the page, if it has to be */
  _getFrameBufferTarget(): THREE.RenderTarget | null;
  /** one for each canvas */
  _frameBufferTargets: Map<object, THREE.RenderTarget>;
  /** and puts it there */
  _renderOutput(drawn: THREE.RenderTarget): void;
  _renderBundles(bundles: { bundleGroup: THREE.BundleGroup; camera: THREE.Camera }[], scene: THREE.Scene, lights: object): void;
  _renderObjects(all: object[], camera: THREE.Camera, scene: THREE.Scene, lights: object): void;
  /** ours: something of the scenery was just recorded, at this version of it */
  recorded?(data: Recorded, version: number): void;
  _currentRenderContext: { clippingContext: object };
  /** what's being recorded, if anything is */
  _currentRenderBundle: object | null;
  /** what it knows of each texture: also all that mentions it */
  _textures: { has(t: THREE.Texture): boolean; get(t: THREE.Texture): { bindGroups?: Set<object> }; _destroyTexture(t: THREE.Texture): void };
  _pipelines: { updateForRender(o: { object: THREE.Object3D }): void; getForRender(o: { object: THREE.Object3D }, making?: Promise<void>[]): object };
  _nodes: {
    needsRefresh(o: Drawn): number;
    getNodeFrame(renderer: object, scene: THREE.Scene, object: THREE.Object3D, camera: THREE.Camera, material: THREE.Material): Frame;
    /** is it to be looked at whether they've changed? */
    updateGroup(n: Numbers): boolean;
  };
  backend: Backend & BlocksBackend & { get(o: object): object; beginBundle(context: object): void; finishBundle(context: object, bundle: object): void; updateBinding(n: Uniforms): void; draw(o: Drawn, info: object): void };
}

/**
 * What the shaders of all batches need to know of a picture, such as where the camera is, or how thick the haze. three.js
 * goes through it for every single thing, but it's the same few numbers for all of them: here each is only looked at once.
 */
class Common {
  private shaders = new Set<object>();
  private known = new Set<object>();
  /** by the first thing that wanted them */
  private wanted: { by: Drawn; before: Changing[]; each: Changing[]; after: Changing[] }[] = [];
  private numbers = new Set<Numbers>();
  /** where those are on the graphics card */
  readonly told: GPUBuffer[] = [];

  /** Another shader is used from now on: that of `by`. */
  add(by: Drawn) {
    const shader = by.getNodeBuilderState();
    if (this.shaders.has(shader)) return;
    this.shaders.add(shader);
    const more = (all: Changing[]) => all.filter((n) => !this.known.has(n) && this.known.add(n));
    // what's different for each thing never changes in what keeps still
    const each = more(shader.updateNodes.filter((n) => n.getUpdateType() !== 'object'));
    const [before, after] = [more(shader.updateBeforeNodes), more(shader.updateAfterNodes)];
    if (before.length + each.length + after.length) this.wanted.push({ by, before, each, after });
    for (const { bindings } of by.getBindings()) for (const b of bindings) if ((b.isNodeUniformsGroup || b.isNodeUniformBuffer) && b.groupNode.shared) this.numbers.add(b);
  }

  /** Before a picture is drawn from `camera`. */
  update({ _nodes: nodes, backend }: Inside, renderer: object, scene: THREE.Scene, camera: THREE.Camera) {
    const about = ({ object }: Drawn) => nodes.getNodeFrame(renderer, scene, object, camera, object.material as THREE.Material);
    // these may draw pictures of their own, such as the sun's shadows, and then all numbers are about those: so they come first
    for (const { by, before } of this.wanted) for (const n of before) about(by).updateBeforeNode(n);
    for (const { by, each } of this.wanted) {
      if (!each.length) continue;
      const frame = about(by);
      for (const n of each) frame.updateNode(n);
    }
    if (this.told.length < this.numbers.size) this.told.splice(0, Infinity, ...[...this.numbers].map((b) => backend.get(b).buffer as GPUBuffer));
    for (const b of this.numbers) {
      if (!nodes.updateGroup(b)) continue;
      if (b.update()) backend.updateBinding(b);
      if (b.updateRanges.length) b.clearUpdateRanges();
    }
    for (const { by, after } of this.wanted) for (const n of after) about(by).updateAfterNode(n);
  }
}

/**
 * Draw the still scenery (scenery.ts) our way. three.js is only shown a stand-in for each batch of it, once for each kind of
 * picture: what it does to draw that is kept, and played for all that's in the batch (batches.ts).
 */
function playBatches(renderer: THREE.WebGPURenderer, told: Blocks['told']) {
  const inside = renderer as unknown as Inside;
  const { backend, _nodes: nodes } = inside;
  const { device } = backend;
  const { createRenderBundleEncoder: encoder } = device;

  /** Have three.js draw a batch's stand-in on a tape. */
  const record = (tape: Tape, { mesh }: Batch, still: Still, camera: THREE.Camera, scene: THREE.Scene, lights: object, common: Common) => {
    const context = inside._currentRenderContext;
    const holder = { bundleGroup: still };
    const data = Object.assign(backend.get(holder), { renderObjects: [] as Drawn[], version: 0 });
    tape.clear();
    device.createRenderBundleEncoder = () => {
      device.createRenderBundleEncoder = encoder;
      return tape as unknown as GPURenderBundleEncoder;
    };
    backend.beginBundle(context);
    const others = inside._currentRenderBundle;
    inside._currentRenderBundle = holder;
    // whatever has changed about it since it was last shown, such as a picture in it that has another size now
    const { needsRefresh } = nodes;
    nodes.needsRefresh = (o) => (o.object === mesh ? THREE.RenderObjectRefreshType.FULL : needsRefresh.call(nodes, o));
    inside._renderObjects([{ object: mesh, geometry: mesh.geometry, material: mesh.material, group: null, clippingContext: context.clippingContext }], camera, scene, lights);
    nodes.needsRefresh = needsRefresh;
    inside._currentRenderBundle = others;
    backend.finishBundle(context, holder);
    tape.version = data.version;
    data.renderObjects.forEach((o) => common.add(o));
    // the graphics card is still working on how to draw it
    if (data.version < 0) {
      tape.settings.length = 0;
      inside.recorded?.(tape, 0);
    }
  };

  inside._renderBundles = function (bundles, scene, lights) {
    const context = this._currentRenderContext;
    for (const { bundleGroup, camera } of bundles) {
      const still = bundleGroup as Still;
      const runs = still.runs.get(camera);
      const heap = still.heap();
      if (!runs || !heap) continue;
      const kind = still.kindOf<Common>(context);
      const { tapes } = kind;
      const common = (kind.common ??= new Common());
      const look = (b: Batch) => {
        let tape = tapes[b.id];
        if (!tape) b.tapes.push((tape = tapes[b.id] = new Tape(told)));
        if (tape.version < 0) record(tape, b, still, camera, scene, lights, common);
      };
      runs.batches.forEach(look);
      runs.coming.splice(0).forEach(look);
      common.update(inside, renderer, scene, camera);
      const pass = backend.get(context) as Pass;
      pass.currentPass.still(runs, tapes, heap, common.told);
      // that leaves other things set
      pass.currentSets = { attributes: {}, bindingGroups: [], pipeline: null, index: null };
    }
  };
}
