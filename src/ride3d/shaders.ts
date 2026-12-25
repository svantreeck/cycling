/**
 * Adding to three.js's own materials. The renderer draws each plain material (MeshLambertMaterial and so on) by way of a
 * material made of nodes, which it makes itself; ours do the same and then whatever `extend` said to change.
 */
import * as THREE from 'three/webgpu';
import { attribute, diffuseColor, uv, varying, vec3, vec4, type Val } from './tsl';

type Builder = THREE.NodeBuilder;

export interface Change {
  /** once the color of a pixel is known: change `diffuseColor`. The last change added comes first, so what lies on top has to be added before what it lies on */
  colored?: () => void;
  /** where each point of the shape goes; a node made once for all the materials that share it, as each makes a shader */
  placed?: Val;
  /** the light that leaves it, before any fog */
  outgoing?: (light: Val) => Val;
  /** what gets written, at the very end */
  shown?: (color: Val) => Val;
}

interface Kept extends Change {
  live: { on: boolean };
}
/** what's kept with a material: three.js copies it to the one it draws with */
interface Changed {
  changes?: Kept[];
}

/**
 * Change how a material is drawn, on top of any changes made to it before. `key` names the change: materials whose
 * changes have the same names share a shader, so whatever makes one differ has to be in it. While `live.on` is false it's
 * left out; set the material's `needsUpdate` after switching it.
 */
export function extend<M extends THREE.Material>(mat: M, key: string, change: Change, live: { on: boolean } = { on: true }): M {
  const base = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : () => '';
  mat.customProgramCacheKey = () => (live.on ? `${key} ${base.call(mat)}` : base.call(mat));
  const own = mat as Changed;
  own.changes = [...(own.changes ?? []), { ...change, live }];
  if (change.placed) (mat as unknown as { positionNode: Val }).positionNode = change.placed;
  return mat;
}

/**
 * The colors a shape has at its corners: in 4 bytes, as slim.ts packs them, or as they are. A `crisp` one (meadow.ts)
 * takes one flat color for each triangle.
 */
function ownColor(g: THREE.BufferGeometry, crisp: boolean) {
  const c = attribute('color', g.getAttribute('color').itemSize === 4 ? 'vec4' : 'vec3');
  const color = varying(g.getAttribute('color').itemSize === 4 ? c.rgb.mul(c.rgb).div(c.a.mul(c.a)) : c);
  return crisp ? color.setInterpolation(THREE.InterpolationSamplingType.FLAT) : color;
}

/** Have the pictures on a material lie further along by `by`, a `shared` value (picture widths and heights). */
export function sliding<M extends THREE.Material>(mat: M, by: Val): M {
  mat.userData.slides = by;
  return extend(mat, `sliding ${by.uuid}`, {});
}

type Kind = new (...a: never[]) => THREE.NodeMaterial;
/** One of three.js's node materials, with our changes. */
function changing<K extends Kind>(Base: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Any = Base as unknown as new (...a: any[]) => any;
  return class extends Any {
    changes: Kept[] = [];

    private each<T extends keyof Change>(what: T, then: (f: NonNullable<Change[T]>) => void) {
      for (const c of [...this.changes].reverse()) if (c.live.on && c[what]) then(c[what]!);
    }

    setup(b: Builder) {
      const { slides } = this.userData as { slides?: Val };
      // whatever is read without saying where
      if (slides) (b as unknown as { context: Record<string, unknown> }).context.getUV = () => uv().add(slides);
      return super.setup(b);
    }

    setupDiffuseColor(b: Builder) {
      const { geometry } = b as unknown as { geometry: THREE.BufferGeometry };
      const { trueAlpha, crisp } = this.userData as { trueAlpha?: boolean; crisp?: boolean };
      const own = this.vertexColors && !trueAlpha && geometry.hasAttribute('color');
      if (own) this.vertexColors = false;
      super.setupDiffuseColor(b);
      if (own) {
        this.vertexColors = true;
        diffuseColor.rgb.mulAssign(ownColor(geometry, !!crisp));
      }
      this.each('colored', (f) => f());
    }

    /** Nothing in our changes needs looking at for each thing by itself: see `shared` (tsl.ts). */
    setupObserver(b: Builder) {
      return unwatched(super.setupObserver(b) as object);
    }

    setupLighting(b: Builder) {
      let light: Val = super.setupLighting(b);
      this.each('outgoing', (f) => (light = f(vec3(light).toVar())));
      return light;
    }

    setupOutput(b: Builder, color: Val) {
      let out: Val = super.setupOutput(b, color);
      this.each('shown', (f) => (out = f(vec4(out))));
      return out;
    }
  };
}

/** Tell three.js that a shader has nothing in it that it has to look at for each thing. */
export const unwatched = <T extends object>(observer: T) => Object.assign(observer, { hasNode: false });

const KINDS = {
  MeshLambertMaterial: changing(THREE.MeshLambertNodeMaterial),
  MeshPhongMaterial: changing(THREE.MeshPhongNodeMaterial),
  MeshBasicMaterial: changing(THREE.MeshBasicNodeMaterial),
};

/** Have a renderer draw with those. */
export function drawChanges(renderer: THREE.WebGPURenderer) {
  const { library } = renderer as unknown as { library: { materialNodes: Map<string, unknown> } };
  for (const [type, kind] of Object.entries(KINDS)) library.materialNodes.set(type, kind);
  playBundles(renderer);
  return renderer;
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

/** Keep the riders' own shadows (riderShadow.ts) off the riders themselves. */
export function standAside(o: THREE.Object3D) {
  o.traverse((x) => {
    for (const m of [(x as THREE.Mesh).material ?? []].flat()) {
      if (m.userData.aside) continue;
      m.userData.aside = true;
      extend(m, 'aside', {});
    }
  });
}
