/**
 * Adding to three.js's own materials. The renderer draws each plain material (MeshLambertMaterial and so on) by way of a
 * material made of nodes, which it makes itself; ours do the same and then whatever `extend` said to change.
 */
import * as THREE from 'three/webgpu';
import { carvedColor, carvedFaces, carvedShine, type Carving } from './carved';
import { landHaze, type LandKind } from './haze';
import { pulledTint, pulledView, pulls } from './pulled';
import {
  attribute, clamp, diffuseColor, faceDirection, Fn, fromCorners, materialReference, mix, normalFlat, normalize, normalLocal, normalViewGeometry, referenceAttribute, select, transformNormalToView, uniform, uv, varying, vec3, vec4, type Val,
} from './tsl';

type Builder = THREE.NodeBuilder;

/**
 * Nothing leaves more light than this, five times what the brightest lamps do. Where edges are smoothed as they're drawn, a
 * pixel that a thing only touches is worked out for a spot just past its edge. On a road far off, seen all but from the side,
 * that can be beyond its horizon, where sums come out endless or as no number at all. Apple's graphics cards drop those as
 * they mix a pixel's samples, others don't, and the glow (effects.ts) then spread a single one: most of the picture was
 * black for a frame.
 */
export const MOST_LIGHT = 16;

export interface Change {
  /** once the color of a pixel is known: change `diffuseColor`. The last change added comes first, so what lies on top has to be added before what it lies on */
  colored?: () => void;
  /** a color that a corner's own is multiplied by, worked out for each corner */
  tinted?: Val;
  /** which way a pixel faces, as the camera sees it: asked for once its color is known */
  faces?: (way: Val) => Val;
  /** which way a corner faces, as the camera sees it, if not as its shape says */
  facing?: Val;
  /** it's lit the same from either side: three.js would turn it round for the back */
  evenly?: boolean;
  /** where each point of the shape goes; a node made once for all the materials that share it, as each makes a shader */
  placed?: Val;
  /** where in the world it's looked up whether a pixel is in the shade, if not where it is: made once, as `placed` */
  shaded?: Val;
  /** how much of the sun gets to a pixel, for how much of it its shadows let by, 0…1 */
  sunlit?: (letBy: Val) => Val;
  /** the light that leaves it, before any fog */
  outgoing?: (light: Val) => Val;
  /** what gets written, at the very end */
  shown?: (color: Val) => Val;
  /** the alpha it leaves, which tells the soft shade something (effects.ts) */
  alpha?: number;
  /** its picture also says how high each spot of it stands (carved.ts) */
  carved?: boolean;
  /** it's land, some of which can be seen however thick the haze (haze.ts) */
  land?: LandKind;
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
  const nodes = mat as unknown as { positionNode: Val; receivedShadowPositionNode: Val; receivedShadowNode: (letBy: Val) => Val };
  if (change.placed) nodes.positionNode = change.placed;
  if (change.shaded) nodes.receivedShadowPositionNode = change.shaded;
  if (change.sunlit) nodes.receivedShadowNode = change.sunlit;
  return mat;
}

/** Show the faces of something from either side, lit the same: blades and leaves that go by the light from above. */
export function eitherSide<M extends THREE.Material>(mat: M): M {
  mat.side = THREE.DoubleSide;
  return extend(mat, 'either side', { evenly: true });
}

/** Have something keep a hint of its color in the thickest haze, as the land does. */
export const asLand = <M extends THREE.Material>(mat: M, land: LandKind = 'near') => extend(mat, `land ${land}`, { land });

/** The colors a shape has at its corners: in 4 bytes, as slim.ts packs them, or as they are. */
function ownColor(g: THREE.BufferGeometry): Val {
  const small = g.getAttribute('color').itemSize === 4;
  const c = attribute('color', small ? 'vec4' : 'vec3');
  return small ? c.rgb.mul(c.rgb).div(c.a.mul(c.a)) : c;
}

/** Have the pictures on a material lie further along by `by`, a `shared` value (picture widths and heights). */
export function sliding<M extends THREE.Material>(mat: M, by: Val): M {
  mat.userData.slides = by;
  return extend(mat, `sliding ${by.uuid}`, {});
}

/**
 * Most things are plain: painted, with a picture on them or not, and lit. What else tells them apart is told their shader in
 * numbers, so that the same one does for all. A graphics card has to work out each shader that's new to it, which can take a
 * phone half a second.
 */
type Lambert = THREE.MeshLambertMaterial & Changed;
interface About {
  material: Lambert;
  object: THREE.Object3D;
}
const about = (get: (of: About) => THREE.Vector4): Val => (uniform(new THREE.Vector4()) as Val).onObjectUpdate(get);
const alphaOf = (all: Kept[] = []) => all.filter((c) => c.live.on && c.alpha !== undefined).at(-1)?.alpha;
/** those of each material, and for which version of it: they're asked for with every frame */
const known = new WeakMap<Lambert, { version: number; flat: number; turns: number; alpha: number }>();
function traitsOf(m: Lambert) {
  let t = known.get(m);
  if (t?.version !== m.version) {
    const evenly = m.changes?.some((c) => c.live.on && c.evenly);
    known.set(m, (t = { version: m.version, flat: +!!m.flatShading, turns: +(m.side === THREE.DoubleSide && !evenly), alpha: alphaOf(m.changes) ?? 1 }));
  }
  return t!;
}
const told = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
/** is each of its faces flat, is it turned round to be lit from the back, do shadows fall on it (sunShadow.ts): 1 or 0; and the alpha it leaves */
export const traits = about(({ material, object }) => {
  const { flat, turns, alpha } = traitsOf(material);
  return told[0].set(flat, turns, object.receiveShadow ? 1 : 0, alpha);
});
/** the light it gives off, and whether its picture says where: 1 or 0 */
const givesOff = about(({ material }) => {
  const { r, g, b } = material.emissive;
  const much = material.emissiveIntensity;
  return told[1].set(r * much, g * much, b * much, material.emissiveMap ? 1 : 0);
});
/** what carved.ts wants to know of a material */
const carving = about(({ material }) => {
  const { depth, shine, gloss } = material.userData.carving as Carving;
  return told[2].set(depth, shine, gloss, 0);
});

/** which way a corner faces, whichever way that's known */
const cornerFaces: Val = Fn((b: Builder) => {
  const { geometry, material } = b as unknown as { geometry: THREE.BufferGeometry; material: Lambert };
  return material.changes?.find((c) => c.facing)?.facing ?? (geometry.hasAttribute('normal') ? transformNormalToView(normalLocal) : vec3(0, 0, 1));
}, 'vec3');
/** and a pixel */
const pixelFaces: Val = Fn(() => {
  const flat = normalFlat.toVar();
  const own = normalize(varying(cornerFaces(), 'v_faces')).toVar();
  return select(traits.x.greaterThan(0.5), flat, own.mul(mix(1, faceDirection, traits.y)));
}, 'vec3');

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

    /** is there nothing about its pixels that `traits` doesn't tell? */
private plain = false;
    /** and is it carved? */
    private get carved() {
      return this.plain && this.changes.some((c) => c.live.on && c.carved);
    }
    private isPlain() {
      const own = this as unknown as Lambert & { isMeshLambertNodeMaterial?: boolean; colorNode: unknown };
      if (!own.isMeshLambertNodeMaterial || !own.fog || own.transparent || own.alphaTest || own.colorNode || own.envMap || own.userData.aside) return false;
      if (own.side === THREE.BackSide || (own.emissiveMap && own.emissiveMap !== own.map)) return false;
      return !this.changes.some((c) => c.live.on && (c.colored || c.faces || c.shaded || c.sunlit || c.outgoing || c.shown || c.land));
    }

    setup(b: Builder) {
      pulls(b);
      this.plain = this.isPlain();
      const { slides } = this.userData as { slides?: Val };
      // whatever is read without saying where
      if (slides && !this.plain) (b as unknown as { context: Record<string, unknown> }).context.getUV = () => uv().add(slides);
      return super.setup(b);
    }

    /** What a corner's color is multiplied by, and that color itself if there is one. */
    private cornerColor(b: Builder): Val {
      const { geometry, object } = b as unknown as { geometry: THREE.BufferGeometry; object: THREE.InstancedMesh };
      const all: Val[] = [];
      if (this.vertexColors && geometry.hasAttribute('color')) all.push(ownColor(geometry));
      if (object.instanceColor) all.push(referenceAttribute('instanceColor', 'vec3'));
      const tint = pulledTint(b);
      if (tint) all.push(tint);
      this.each('tinted', (t) => all.push(t));
      return all.length ? all.reduce((a, c) => a.mul(c)) : vec3(1);
    }

    private plainColor(b: Builder) {
      const { map, userData } = this as unknown as Lambert;
      const { slides } = userData as { slides?: Val };
      const own = materialReference('color', 'color').mul(fromCorners(vec3(this.cornerColor(b))));
      if (!map) {
        this.emissiveNode = givesOff.xyz;
        return diffuseColor.assign(vec4(own, 1));
      }
      const here = varying(slides ? uv().add(slides) : uv());
      const seen = this.carved ? carvedColor(b, here, pixelFaces(), carving).toVar() : materialReference('map', 'texture').context({ getUV: () => here }).toVar();
      this.emissiveNode = givesOff.xyz.mul(mix(vec3(1), seen.rgb, givesOff.w));
      diffuseColor.assign(vec4(own.mul(seen.rgb), 1));
    }

    setupPositionView(b: Builder) {
      return pulledView(b) ?? super.setupPositionView(b);
    }

    setupDiffuseColor(b: Builder) {
      if (this.plain) return this.plainColor(b);
      const { geometry } = b as unknown as { geometry: THREE.BufferGeometry };
      const { trueAlpha } = this.userData as { trueAlpha?: boolean };
      const own = this.vertexColors && !trueAlpha && geometry.hasAttribute('color');
      if (own) this.vertexColors = false;
      super.setupDiffuseColor(b);
      if (own) {
        this.vertexColors = true;
        diffuseColor.rgb.mulAssign(fromCorners(ownColor(geometry)));
      }
      const tint = pulledTint(b);
      if (tint) diffuseColor.rgb.mulAssign(varying(tint));
      this.each('tinted', (t) => diffuseColor.rgb.mulAssign(varying(t)));
      this.each('colored', (f) => f());
    }

    setupNormal(b: Builder) {
      if (this.plain) return this.carved ? carvedFaces() : pixelFaces();
      let way: Val = super.setupNormal(b);
      this.each('evenly', () => (way = normalViewGeometry));
      this.each('facing', (f) => (way = normalize(varying(f))));
      this.each('faces', (f) => (way = f(way)));
      return way;
    }

    /** Nothing in our changes needs looking at for each thing by itself: see `shared` (tsl.ts). */
    setupObserver(b: Builder) {
      return unwatched(super.setupObserver(b) as object, this as unknown as THREE.NodeMaterial);
    }

    setupLighting(b: Builder) {
      let light: Val = super.setupLighting(b);
      if (this.carved) light = carvedShine(vec3(light), carving);
      this.each('outgoing', (f) => (light = f(vec3(light).toVar())));
      return light;
    }

    setupFog(b: Builder, color: Val) {
      const of = b as unknown as { fogNode?: object };
      const all = of.fogNode;
      const land = this.changes.find((c) => c.live.on && c.land)?.land;
      if (all && land) of.fogNode = landHaze.get(all)?.[land] ?? all;
      const out: Val = super.setupFog(b, color);
      of.fogNode = all;
      return out;
    }

    setupOutput(b: Builder, color: Val) {
      const { rgb, a }: Val = vec4(super.setupOutput(b, color)).toVar();
      // no number at all becomes 0
      let out: Val = vec4(clamp(rgb, 0, MOST_LIGHT), this.plain ? traits.w : (alphaOf(this.changes) ?? a));
      this.each('shown', (f) => (out = f(vec4(out))));
      return out;
    }
  };
}

const live = new WeakSet<object>();
/** This way to place a shape goes by numbers of the thing itself. three.js can't tell when they change, so it sends them for every picture. */
export function byItself(placed: Val): Val {
  live.add(placed);
  return placed;
}
/** Tell three.js that a shader has nothing else in it that it has to look at for each thing. */
export const unwatched = <T extends object>(observer: T, { positionNode }: { positionNode: object | null }) => Object.assign(observer, { hasNode: !!positionNode && live.has(positionNode) });

/** what each of three.js's plain materials is drawn with (renderer.ts) */
export const KINDS = {
  MeshLambertMaterial: changing(THREE.MeshLambertNodeMaterial),
  MeshPhongMaterial: changing(THREE.MeshPhongNodeMaterial),
  MeshBasicMaterial: changing(THREE.MeshBasicNodeMaterial),
};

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
