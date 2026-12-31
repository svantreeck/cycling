/**
 * A page and a graphics card that only seem to be there: whatever is asked of them, they do nothing. Tests draw with them,
 * and so does the build, to find out which shaders riders' devices will need (bake.ts).
 */
type Any = Record<string | symbol, unknown>;

/** stands in for all that a page or a graphics card has: whatever is asked of it, it's there, and does nothing */
const anything = new Proxy(() => {}, {
  get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : anything),
  apply: () => anything,
}) as unknown as Any;

/** The same, but this much is known about it. */
const like = (known: object = {}) => new Proxy(known as Any, { get: (o, k) => (k in o ? o[k] : anything[k]) });

/** what any recent phone, tablet or computer can do */
const FEATURES = ['core-features-and-limits', 'depth-clip-control', 'depth32float-stencil8', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable', 'clip-distances', 'dual-source-blending'];

const device = () =>
  like({
    features: new Set(FEATURES),
    limits: { maxUniformBufferBindingSize: 65536 },
    lost: new Promise(() => {}),
    queue: like(),
    createShaderModule: () => like(),
    createBindGroupLayout: () => like(),
    createPipelineLayout: () => like(),
    createRenderPipeline: () => like(),
    createRenderPipelineAsync: async () => like(),
    createTexture: ({ size, ...how }: GPUTextureDescriptor) => {
      const [width, height = 1, depthOrArrayLayers = 1] = Symbol.iterator in Object(size) ? (size as number[]) : [(size as GPUExtent3DDict).width, (size as GPUExtent3DDict).height, (size as GPUExtent3DDict).depthOrArrayLayers];
      return like({ dimension: '2d', mipLevelCount: 1, sampleCount: 1, ...how, width, height, depthOrArrayLayers });
    },
    popErrorScope: async () => null,
  });

/** as WebGPU has them */
export const FLAGS = {
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUMapMode: { READ: 1, WRITE: 2 },
};

/** pictures are painted on a canvas: one that takes any call will do here */
export const pen = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => anything), set: () => true });

const canvas = () => ({ style: {}, width: 8, height: 8, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: (kind: string) => (kind === '2d' ? pen : anything) });

const refreshed: FrameRequestCallback[] = [];
/** The screen is refreshed. three.js goes by that: it draws the sun's shadows once for each. */
export function refresh() {
  for (const then of refreshed.splice(0)) then(performance.now());
}

/** Run something with a page and a graphics card that only seem to be there, on a device that says it's a `userAgent`; it gets a canvas to draw to. */
export async function pretend<T>(run: (canvas: HTMLCanvasElement) => Promise<T>, userAgent = ''): Promise<T> {
  const page = { document: { createElement: canvas, createElementNS: canvas }, window: { devicePixelRatio: 1 } };
  Object.assign(globalThis, page, FLAGS, { self: globalThis, requestAnimationFrame: (then: FrameRequestCallback) => refreshed.push(then), cancelAnimationFrame: () => {}, GPURenderBundleEncoder: class {} });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent, gpu: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ({ features: new Set(FEATURES), limits: {}, requestDevice: async () => device() }) } } });
  try {
    return await run(canvas() as never);
  } finally {
    // much else goes by whether there's a page
    for (const k of Object.keys(page)) delete (globalThis as Any)[k];
  }
}
