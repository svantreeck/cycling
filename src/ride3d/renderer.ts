/**
 * three.js's renderer, with what we change in it. Whatever leans on parts of it that it keeps to itself is here, in
 * sunShadow.ts or in ../fastArrays.ts, as of 0.188: look there first when a newer three.js breaks something, which
 * everyRoute.test.ts would tell.
 */
import * as THREE from 'three/webgpu';
import { KINDS } from './shaders';

/** Make one that draws materials with our changes (shaders.ts), and recorded scenery (scenery.ts) well. `start` it before use. */
export function makeRenderer(how: ConstructorParameters<typeof THREE.WebGPURenderer>[0]) {
  const renderer = new THREE.WebGPURenderer(how);
  const { library } = renderer as unknown as { library: { materialNodes: Map<string, unknown> } };
  for (const [type, kind] of Object.entries(KINDS)) library.materialNodes.set(type, kind);
  playBundles(renderer);
  return renderer;
}

/** Get hold of the graphics card, by way of WebGL 2 where there's no WebGPU. */
export async function start(renderer: THREE.WebGPURenderer) {
  await renderer.init();
  tellSent(renderer);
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

interface Pass {
  renderBundles: GPURenderBundle[];
  currentPass: GPURenderPassEncoder;
  currentSets: object;
}
interface Drawn {
  camera: THREE.Camera;
  getNodeBuilderState(): object;
}
interface Bundle {
  bundleGroup: THREE.BundleGroup;
  camera: THREE.Camera;
}
/** the parts of three.js's renderer that it keeps to itself */
interface Inside {
  _renderBundles(...a: unknown[]): void;
  _renderBundle(b: Bundle, ...a: unknown[]): void;
  _bundleNeedsUpdate(g: THREE.BundleGroup, data: object): boolean;
  _bundles: { get(g: THREE.BundleGroup, camera: THREE.Camera, context: object): object };
  _currentRenderContext: object;
  backend: { get(o: object): object; isWebGPUBackend?: boolean };
}

/** Three things about how three.js plays back recorded scenery (scenery.ts), as of 0.188. */
function playBundles(renderer: THREE.WebGPURenderer) {
  const inside = renderer as unknown as Inside;
  const { _renderBundle: play, _renderBundles: playAll } = inside;
  inside._renderBundle = function (bundle, ...a) {
    const data = this.backend.get(this._bundles.get(bundle.bundleGroup, bundle.camera, this._currentRenderContext)) as { renderObjects: Drawn[] };
    const fresh = this._bundleNeedsUpdate(bundle.bundleGroup, data);
    // the pictures of the sun's shadows share what it keeps about each thing, which says it was last drawn from the other's camera
    if (!fresh) for (const o of data.renderObjects) o.camera = bundle.camera;
    play.call(this, bundle, ...a);
    if (!fresh) return;
    // it asks everything in there whether it has changed. Nothing has, but for what's the same for all that share a
    // shader (see `shared` in tsl.ts), so one of each will do
    const seen = new Set<object>();
    data.renderObjects = data.renderObjects.filter((o) => !seen.has(o.getNodeBuilderState()) && seen.add(o.getNodeBuilderState()));
  };
  // It puts them at the end of a picture, so what's see-through would be painted over: play them straight away
  inside._renderBundles = function (...a) {
    playAll.apply(this, a);
    if (!this.backend.isWebGPUBackend) return;
    const pass = this.backend.get(this._currentRenderContext) as Pass;
    pass.currentPass.executeBundles(pass.renderBundles);
    pass.renderBundles = [];
    // that leaves nothing set
    pass.currentSets = { attributes: {}, bindingGroups: [], pipeline: null, index: null };
  };
}
