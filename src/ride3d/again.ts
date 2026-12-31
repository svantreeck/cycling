/**
 * Some twenty pictures a frame are worked out from others, each by a single shader that covers all of it (passes.ts).
 * three.js goes about every one of them as if it were a whole scene, though they come out the same way each time. So it's
 * asked how to draw one the first time, and once more whenever that changes. In between, all there is to look at is what
 * its shader is told, and which pictures it reads.
 */
import type * as THREE from 'three/webgpu';
import type { Backend, Handover } from './handover';

/** what three.js keeps for a thing in a kind of picture */
interface Drawn {
  pipeline: object;
  context: { viewport: boolean; scissor: boolean; stencil: boolean };
  getBindings(): object[];
  getVertexBuffers(): object[];
  getIndex(): object | null;
}
/** the parts of three.js's renderer that it keeps to itself */
interface Inside {
  backend: Backend & { get(o: object): object; draw(o: Drawn, info: object): void };
  info: { calls: number };
  _nodes: { nodeFrame: { renderId: number }; updateBefore(o: Drawn): void; updateForRender(o: Drawn): void; updateAfter(o: Drawn): void };
  _bindings: { updateForRender(o: Drawn): void };
}

/** How a picture was drawn. */
interface Way {
  readonly to: THREE.RenderTarget;
  /** its material may be made anew */
  readonly version: number;
  readonly drawn: Drawn;
  readonly into: GPURenderPassDescriptor;
  readonly pipeline: GPURenderPipeline;
}

export class Again {
  private ways = new Map<THREE.Material, Way>();
  /** what's no longer drawn like that */
  private forget = ({ target }: { target: unknown }) => {
    for (const [mat, { to }] of this.ways) if (mat === target || to === target) this.ways.delete(mat);
  };

  private inside: Inside;

  constructor(renderer: THREE.WebGPURenderer, private handover: Handover) {
    this.inside = renderer as unknown as Inside;
  }

  /** Draw `mat` all over `to`: the way it was the last time, or else as three.js does it (`draw`). */
  draw(mat: THREE.Material, to: THREE.RenderTarget, draw: () => void) {
    const way = this.ways.get(mat);
    if (!way || way.to !== to || way.version !== mat.version) return this.watch(mat, to, draw);
    const { backend, info, _nodes: nodes, _bindings: bindings } = this.inside;
    const { drawn, into, pipeline } = way;
    const { nodeFrame } = nodes;
    // what's the same for all in a picture is only looked at once in each
    const was = nodeFrame.renderId;
    nodeFrame.renderId = ++info.calls;
    nodes.updateBefore(drawn);
    nodes.updateForRender(drawn);
    bindings.updateForRender(drawn);
    const picture = this.handover.picture(into);
    picture.setPipeline(pipeline);
    drawn.getBindings().forEach((g, i) => picture.setBindGroup(i, (backend.get(g) as { group: GPUBindGroup }).group));
    picture.draw(3, 1, 0, 0);
    this.handover.add(picture);
    nodes.updateAfter(drawn);
    nodeFrame.renderId = was;
  }

  /** Have three.js draw it, and note how. */
  private watch(mat: THREE.Material, to: THREE.RenderTarget, draw: () => void) {
    this.ways.delete(mat);
    const { backend } = this.inside;
    const all: Drawn[] = [];
    const { draw: one } = backend;
    backend.draw = function (o, info) {
      all.push(o);
      one.call(this, o, info);
    };
    try {
      draw();
    } finally {
      backend.draw = one;
    }
    const [drawn] = all;
    const { pipeline } = (drawn ? backend.get(drawn.pipeline) : {}) as { pipeline?: GPURenderPipeline };
    if (!pipeline || all.length > 1) return;
    const { context } = drawn;
    // there's more to it than what's done above
    if (context.viewport || context.scissor || context.stencil || drawn.getIndex() || drawn.getVertexBuffers().length || to.textures.some((t) => t.generateMipmaps)) return;
    const { descriptor: into } = backend.get(context) as { descriptor: GPURenderPassDescriptor };
    this.ways.set(mat, { to, version: mat.version, drawn, into, pipeline });
    for (const x of [mat, to] as THREE.EventDispatcher<{ dispose: object }>[]) if (!x.hasEventListener('dispose', this.forget)) x.addEventListener('dispose', this.forget);
  }
}
