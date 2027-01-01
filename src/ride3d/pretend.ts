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

/** how many bytes a pixel takes, of each kind of picture there is in the app */
const PIXEL: Partial<Record<GPUTextureFormat, number>> = { r8unorm: 1, depth16unorm: 2, r16float: 2, rg8unorm: 2, rgba16float: 8 };

/** what's on a card: how many bytes, and what it was made as */
type There = Map<object, { bytes: number; how: GPUBufferDescriptor | GPUTextureDescriptor }>;
/** A picture that a card was told to draw: how often it was told to draw something in it, and how many triangles that was in all. */
export interface Drawn {
  /** what its colors are drawn on, if it has any: a shadow hasn't */
  on?: GPUTexture | 'page';
  /** does it know how far off things are? One that's worked out from others doesn't */
  depth: boolean;
  draws: number;
  triangles: number;
}
const cards = new WeakMap<object, { there: There; drawn: Drawn[] }>();
/** All that has been made on a card, and not been let go of since. Real ones may also notice by themselves that nobody has something any more, but late. */
export const thereOn = (device: GPUDevice) => cards.get(device)!.there;
/** The pictures it was told to draw since this was last asked. */
export const drawnOn = (device: GPUDevice) => cards.get(device)!.drawn.splice(0);

/** which picture something is a view of */
const pictureOf = new WeakMap<object, GPUTexture>();

/** Writes down what's drawn. */
const notes = (drawn: Drawn[]) =>
  like({
    beginRenderPass: ({ colorAttachments: [color], depthStencilAttachment: depth }: { colorAttachments: (GPURenderPassColorAttachment | null)[]; depthStencilAttachment?: object }) => {
      const one: Drawn = { on: color ? (pictureOf.get(color.view) ?? 'page') : undefined, depth: !!depth, draws: 0, triangles: 0 };
      drawn.push(one);
      const draw = (corners: number, times = 1) => {
        one.draws++;
        one.triangles += (corners / 3) * times;
      };
      // one takes corners as they come, and the other goes by a list of them
      return like({ draw, drawIndexed: draw });
    },
  });

function device() {
  const there: There = new Map();
  const drawn: Drawn[] = [];
  const made = (o: Any, how: GPUBufferDescriptor | GPUTextureDescriptor, bytes: number) => {
    there.set(o, { bytes, how });
    o.destroy = () => void there.delete(o);
    return o;
  };
  const it = like({
    features: new Set(FEATURES),
    limits: { maxUniformBufferBindingSize: 65536 },
    lost: new Promise(() => {}),
    queue: like(),
    createShaderModule: () => like(),
    createBindGroupLayout: () => like(),
    createPipelineLayout: () => like(),
    createRenderPipeline: () => like(),
    createRenderPipelineAsync: async () => like(),
    createCommandEncoder: () => notes(drawn),
    createBuffer: (how: GPUBufferDescriptor) => made(like({ ...how }), how, how.size),
    createTexture: (all: GPUTextureDescriptor) => {
      const { size, ...how } = all;
      const [width, height = 1, depthOrArrayLayers = 1] = Symbol.iterator in Object(size) ? (size as number[]) : [(size as GPUExtent3DDict).width, (size as GPUExtent3DDict).height, (size as GPUExtent3DDict).depthOrArrayLayers];
      const picture = { dimension: '2d', mipLevelCount: 1, sampleCount: 1, ...how, width, height, depthOrArrayLayers };
      let pixels = 0;
      for (let m = 0; m < picture.mipLevelCount; m++) pixels += Math.max(1, width >> m) * Math.max(1, height >> m) * Math.max(1, how.dimension === '3d' ? depthOrArrayLayers >> m : depthOrArrayLayers);
      const own = like(picture);
      own.createView = () => {
        const view = like();
        pictureOf.set(view, own as object as GPUTexture);
        return view;
      };
      return made(own, all, pixels * picture.sampleCount * (PIXEL[how.format] ?? 4));
    },
    popErrorScope: async () => null,
  });
  cards.set(it, { there, drawn });
  return it;
}

/** as WebGPU has them */
export const FLAGS = {
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
  GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUMapMode: { READ: 1, WRITE: 2 },
};

/** How much has been painted on canvases so far: calls that draw, or make a gradient to draw with, and pixels that were read back. */
export const brushwork = { strokes: 0, read: 0 };
const STROKES = new Set<string | symbol>(['fill', 'fillRect', 'fillText', 'stroke', 'strokeRect', 'strokeText', 'drawImage', 'putImageData', 'createLinearGradient', 'createRadialGradient', 'createConicGradient']);
const readBack = (_x: number, _y: number, w: number, h: number) => {
  brushwork.read += w * h;
  return { data: new Uint8ClampedArray(w * h * 4) };
};
/** pictures are painted on a canvas: one that takes any call will do here */
export const pen = new Proxy({}, {
  get(_, k) {
    if (k === 'getImageData') return readBack;
    if (STROKES.has(k)) brushwork.strokes++;
    return () => anything;
  },
  set: () => true,
});

const canvas = () => ({ style: {}, width: 8, height: 8, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: (kind: string) => (kind === '2d' ? pen : anything) });

const refreshed: FrameRequestCallback[] = [];
/** The screen is refreshed. */
export function refresh() {
  for (const then of refreshed.splice(0)) then(performance.now());
}

/** Run something with a page and a graphics card that only seem to be there, on a device that says it's a `userAgent`, with so many pixels to one of CSS's, each way; it gets a canvas to draw to. */
export async function pretend<T>(run: (canvas: HTMLCanvasElement) => Promise<T>, userAgent = '', devicePixelRatio = 1): Promise<T> {
  const page = { document: { createElement: canvas, createElementNS: canvas }, window: { devicePixelRatio } };
  Object.assign(globalThis, page, FLAGS, { self: globalThis, requestAnimationFrame: (then: FrameRequestCallback) => refreshed.push(then), cancelAnimationFrame: () => {}, GPURenderBundleEncoder: class {} });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent, gpu: { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ({ features: new Set(FEATURES), limits: {}, requestDevice: async () => device() }) } } });
  try {
    return await run(canvas() as never);
  } finally {
    // much else goes by whether there's a page
    for (const k of Object.keys(page)) delete (globalThis as Any)[k];
  }
}
