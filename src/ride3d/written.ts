/** For tests: drawing without a graphics card, and the shaders three.js writes for a material with our changes. */
import * as THREE from 'three/webgpu';
import { makeRenderer, start } from './renderer';

/** stands in for all of the graphics card: whatever is asked of it, it is there, and does nothing */
const anything: unknown = new Proxy(() => {}, {
  get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : anything),
  apply: () => anything,
});
/** every shader the graphics card has been given */
export const shaders = new Set<string>();
const device = () => new Proxy({ createShaderModule: ({ code }: { code: string }) => (shaders.add(code), anything), features: new Set(['core-features-and-limits']), limits: { maxUniformBufferBindingSize: 65536 }, lost: new Promise(() => {}), popErrorScope: async () => null } as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : (anything as Record<string | symbol, unknown>)[k]) });
const flags = new Proxy({}, { get: () => 1 });

/** A graphics card for the lists of the still scenery (heap.ts), that only keeps what it's given: what's in a buffer is in its `bytes`. */
export function listCard() {
  Object.assign(globalThis, { GPUBufferUsage: flags });
  const made: { label: string; size: number; bytes: Uint8Array; gone: boolean }[] = [];
  const card = {
    device: {
      createBuffer: ({ label = '', size }: GPUBufferDescriptor) => {
        const b = { label, size, bytes: new Uint8Array(size), gone: false, destroy: () => void (b.gone = true) };
        made.push(b);
        return b as unknown as GPUBuffer;
      },
      createBindGroup: (how: GPUBindGroupDescriptor) => ({ ...how }) as unknown as GPUBindGroup,
    },
    write(to: GPUBuffer, at: number, data: ArrayBufferView, from = 0, size?: number) {
      const each = (data as Uint32Array).BYTES_PER_ELEMENT;
      const n = (size ?? data.byteLength / each - from) * each;
      // as strict as the real one
      if (at % 4 || n % 4) throw new Error('it only takes whole words');
      (to as unknown as { bytes: Uint8Array }).bytes.set(new Uint8Array(data.buffer, data.byteOffset + from * each, n), at);
    },
  };
  return { card, made };
}

/** pictures are painted on a canvas: one that takes any call will do here */
const pen = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => anything), set: () => true });

const canvas = () => ({ style: {}, width: 8, height: 8, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: (kind: string) => (kind === '2d' ? pen : anything) });

/** Run something with a page and a graphics card that only seem to be there; it gets a canvas to draw to. */
export async function pretend<T>(run: (canvas: HTMLCanvasElement) => Promise<T>): Promise<T> {
  const page = { document: { createElement: canvas, createElementNS: canvas }, window: { devicePixelRatio: 1 } };
  Object.assign(globalThis, page, { self: globalThis, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, GPUTextureUsage: flags, GPUBufferUsage: flags, GPUShaderStage: flags, GPUMapMode: flags, GPURenderBundleEncoder: class {} });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: '', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ({ features: new Set(), limits: {}, requestDevice: async () => device() }) } } });
  try {
    return await run(canvas() as never);
  } finally {
    // much else goes by whether there's a page
    for (const k of Object.keys(page)) delete (globalThis as Record<string, unknown>)[k];
  }
}

let renderer: THREE.WebGPURenderer | undefined;

/** what a shape says about each of its corners, and in how many numbers */
type Says = Record<string, number>;

/** `says`: what the shape has besides places and which way they face. `light` shines on it, `shaded` has shadows fall on it, `many` makes it one of many copies, and it stands in a `haze`. */
export async function written(mat: THREE.Material, { says = {}, light, shaded = false, many = false, haze }: { says?: Says; light?: THREE.Light; shaded?: boolean; many?: boolean; haze?: object } = {}) {
  const g = new THREE.BufferGeometry();
  for (const [name, n] of Object.entries({ position: 3, normal: 3, uv: 2, ...says })) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * n), n));
  const mesh = many ? new THREE.InstancedMesh(g, mat, 2) : new THREE.Mesh(g, mat);
  mesh.receiveShadow = shaded;
  const scene = new THREE.Scene().add(mesh, light ?? new THREE.HemisphereLight());
  if (haze) (scene as unknown as { fogNode: object }).fogNode = haze;
  return pretend(async (canvas) => {
    if (!renderer) {
      renderer = makeRenderer({ canvas });
      renderer.shadowMap.enabled = true;
      await start(renderer);
    }
    const { vertexShader, fragmentShader } = await renderer.debug.getShaderAsync(scene, new THREE.PerspectiveCamera(), mesh);
    return { vertex: vertexShader!, fragment: fragmentShader! };
  });
}
