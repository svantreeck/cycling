/** For tests: the shaders three.js writes for a material with our changes, without a graphics card. */
import * as THREE from 'three/webgpu';
import { drawChanges } from './shaders';

/** stands in for all of the graphics card: whatever is asked of it, it is there, and does nothing */
const anything: unknown = new Proxy(() => {}, {
  get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : anything),
  apply: () => anything,
});
const flags = new Proxy({}, { get: () => 1 });

/** pictures are painted on a canvas: one that takes any call will do here */
const pen = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => anything), set: () => true });

let renderer: THREE.WebGPURenderer | undefined;
async function start() {
  if (renderer) return renderer;
  const canvas = { style: {}, width: 8, height: 8, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => anything };
  Object.assign(globalThis, { self: globalThis, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, GPUTextureUsage: flags, GPUBufferUsage: flags, GPUShaderStage: flags, GPUMapMode: flags });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: '', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } } });
  const device = new Proxy({ features: new Set(), limits: { maxUniformBufferBindingSize: 65536 }, lost: new Promise(() => {}), popErrorScope: async () => null } as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : anything) });
  renderer = drawChanges(new THREE.WebGPURenderer({ canvas, device } as never));
  renderer.shadowMap.enabled = true;
  await renderer.init();
  return renderer;
}

/** what a shape says about each of its corners, and in how many numbers */
type Says = Record<string, number>;

/** `says`: what the shape has besides places and which way they face. `light` shines on it, `shaded` has shadows fall on it, and `many` makes it one of many copies. */
export async function written(mat: THREE.Material, { says = {}, light, shaded = false, many = false }: { says?: Says; light?: THREE.Light; shaded?: boolean; many?: boolean } = {}) {
  const g = new THREE.BufferGeometry();
  for (const [name, n] of Object.entries({ position: 3, normal: 3, uv: 2, ...says })) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * n), n));
  const mesh = many ? new THREE.InstancedMesh(g, mat, 2) : new THREE.Mesh(g, mat);
  mesh.receiveShadow = shaded;
  const scene = new THREE.Scene().add(mesh, light ?? new THREE.HemisphereLight());
  const had = (globalThis as { document?: unknown }).document;
  Object.assign(globalThis, { document: { createElement: () => ({ style: {}, getContext: () => pen }) } });
  try {
    const { vertexShader, fragmentShader } = await (await start()).debug.getShaderAsync(scene, new THREE.PerspectiveCamera(), mesh);
    return { vertex: vertexShader!, fragment: fragmentShader! };
  } finally {
    Object.assign(globalThis, { document: had });
  }
}
