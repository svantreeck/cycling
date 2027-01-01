/**
 * What a graphics card has worked out so far: shaders, and ways to draw with them. One takes a phone up to half a second,
 * so whoever asks for the same again gets the one there is. A list of them, made when the app is built (bake.ts), can also
 * be gone through before anyone asks (ahead.ts).
 */

/** A way to draw: by which shaders, what they're told, and all else that WebGPU wants to know. */
export interface Way {
  /** which of the texts, for the corners and for the pixels */
  vertex: number;
  fragment?: number;
  /** which of the groups, or `auto` if WebGPU is to go by the shaders */
  told: number[] | 'auto';
  rest: { corners: Omit<GPUVertexState, 'module'>; pixels?: Omit<GPUFragmentState, 'module'> } & Pick<GPURenderPipelineDescriptor, 'primitive' | 'depthStencil' | 'multisample'>;
}
export interface Ways {
  /** the shaders */
  texts: string[];
  /** what can be told a shader together */
  groups: GPUBindGroupLayoutEntry[][];
  ways: Way[];
  /** the first so many of them are always needed, and the others only for some: without it, they all are */
  always?: number;
}

/** All there is to say about each of them. */
const inFull = ({ texts, groups, ways }: Ways) =>
  ways.map(({ vertex, fragment, told, rest }) => JSON.stringify([texts[vertex], fragment !== undefined && texts[fragment], told === 'auto' ? told : told.map((i) => groups[i]), rest]));

/**
 * What was asked of a graphics card that isn't in the list it was given ahead, so that whoever rides waits for it: a line for
 * each, with where it first differs from the shader in the list that's most like it.
 */
export function unlisted(asked: Ways, list: Ways): string[] {
  const listed = new Set(inFull(list));
  const all = inFull(asked);
  return asked.ways.flatMap(({ vertex, fragment = vertex }, i) => {
    if (listed.has(all[i])) return [];
    const text = [fragment, vertex].map((n) => asked.texts[n]).find((t) => !list.texts.includes(t));
    if (!text) return ['its shaders are in there, but not to draw with them like that'];
    const lines = text.split('\n');
    const some = new Set(lines);
    const likeness = (other: string[]) => other.filter((l) => some.has(l)).length / Math.max(other.length, lines.length);
    const near = list.texts.map((t) => t.split('\n')).reduce((a, b) => (likeness(b) > likeness(a) ? b : a));
    const at = lines.findIndex((l, k) => l !== near[k]);
    return [`line ${at + 1} of its shader is "${lines[at]?.trim()}", where it's "${near[at]?.trim()}" in there`];
  });
}

/** so many are worked out at a time, ahead, by a card that does them on the side: there's to be room for what's asked for meanwhile */
const AT_ONCE = 4;
/** one that doesn't gets this long (ms) before it's everyone else's turn: it's done with several by then, if the browser has kept them */
const TURN_MS = 8;
/** what the card has read of a shader is let go of once none has been worked out for this long (ms) */
const FORGET_MS = 5000;

/** What whoever wants a shader is given for it. */
interface Text extends GPUShaderModule {
  code: string;
}

export class Known {
  private modules = new Map<string, Text>();
  /**
   * What the card has read of them, to work out how to draw with them. In Safari that takes a hundred times as much memory as
   * the text, more than all the pictures of a ride do, and it can't be told to let go: so nobody else gets hold of these.
   */
  private read = new Map<Text, GPUShaderModule>();
  private forgetting?: ReturnType<typeof setTimeout>;
  private groups = new Map<string, GPUBindGroupLayout>();
  private layouts = new Map<string, GPUPipelineLayout>();
  /** which of them something is, or which groups a layout has */
  private numbers = new WeakMap<object, number>();
  private told = new WeakMap<object, number[]>();
  /** what's been asked for: all there is to say about each, as a text */
  private asked = new Set<string>();
  private making = new Map<string, Promise<GPURenderPipeline>>();
  private made = new Map<string, GPURenderPipeline>();
  /** the one that was last asked for ahead of time, if it was there already: whoever asked is told a while later */
  there?: GPURenderPipeline;
  /**
   * Does the card do them on the side? In Safari on an iPad it doesn't: whatever else it's asked for waits until it's done
   * with one, and so does the page if there's a picture on it that moves. No browser says so, but it shows (`ahead`).
   */
  private aside = false;

  /** From here on `device` remembers. */
  constructor(private device: GPUDevice) {
    const { createShaderModule, createBindGroupLayout, createPipelineLayout, createRenderPipeline, createRenderPipelineAsync } = device;
    const once = <T extends object>(all: Map<string, T>, key: string, make: () => T) => {
      let had = all.get(key);
      if (!had) {
        all.set(key, (had = make()));
        this.numbers.set(had, all.size - 1);
      }
      return had;
    };
    const read = (m: GPUShaderModule) => {
      const text = m as Text;
      let one = this.read.get(text);
      if (!one) this.read.set(text, (one = createShaderModule.call(device, { code: text.code })));
      clearTimeout(this.forgetting);
      this.forgetting = setTimeout(() => this.read.clear(), FORGET_MS);
      // the build isn't to wait for that
      (this.forgetting as unknown as { unref?(): void }).unref?.();
      return one;
    };
    const written = (code: string): Text => {
      const text = { code, label: '', getCompilationInfo: () => read(text).getCompilationInfo() } as Text;
      return text;
    };
    const readAll = ({ vertex, fragment, ...rest }: GPURenderPipelineDescriptor): GPURenderPipelineDescriptor => ({
      ...rest,
      vertex: { ...vertex, module: read(vertex.module) },
      ...(fragment && { fragment: { ...fragment, module: read(fragment.module) } }),
    });
    Object.assign(device, {
      createShaderModule: (d) => once(this.modules, d.code, () => written(d.code)),
      createBindGroupLayout: (d) => once(this.groups, JSON.stringify(d.entries), () => createBindGroupLayout.call(device, d)),
      createPipelineLayout: (d) => {
        const told = Array.from(d.bindGroupLayouts, (g) => this.numbers.get(g!)!);
        const layout = once(this.layouts, told.join(), () => createPipelineLayout.call(device, d));
        this.told.set(layout, told);
        return layout;
      },
      // it can't be known yet whether one that's wanted at once will do, so those aren't kept
      createRenderPipeline: (d) => this.made.get(this.keyOf(d)) ?? createRenderPipeline.call(device, readAll(d)),
      createRenderPipelineAsync: (d) => {
        const key = this.keyOf(d);
        this.there = this.made.get(key);
        let making = this.making.get(key);
        if (!making) {
          this.making.set(key, (making = createRenderPipelineAsync.call(device, readAll(d))));
          making.then((way) => this.made.set(key, way), () => this.making.delete(key));
        }
        return making;
      },
    } satisfies Partial<GPUDevice>);
  }

  private keyOf({ layout, vertex: { module: v, ...corners }, fragment, primitive, depthStencil, multisample }: GPURenderPipelineDescriptor) {
    const { module: f, ...pixels } = fragment ?? {};
    const way = { vertex: this.numbers.get(v)!, fragment: f && this.numbers.get(f), told: layout === 'auto' ? layout : this.told.get(layout)!, rest: { corners, pixels: fragment && (pixels as Omit<GPUFragmentState, 'module'>), primitive, depthStencil, multisample } };
    const key = JSON.stringify(way);
    this.asked.add(key);
    return key;
  }

  /** All that's been asked for, in that order. */
  get all(): Ways {
    return { texts: [...this.modules.keys()], groups: [...this.groups.keys()].map((g) => JSON.parse(g) as GPUBindGroupLayoutEntry[]), ways: [...this.asked].map((w) => JSON.parse(w) as Way) };
  }

  /**
   * Work these out before anyone asks: `atOnce` of them at a time, or as many as won't be noticed while that says nothing. If
   * all else has to wait for the card meanwhile, it's one by one, when it's `quiet`. That's done once all that's always needed
   * is there: then come the others, one by one. What the card can't do is left for whoever needs it, to say so.
   */
  async ahead({ texts, groups, ways, always = ways.length }: Ways, stopped = () => false, atOnce: () => number | undefined = () => undefined, quiet = async () => {}) {
    const { device } = this;
    const module = (i: number) => device.createShaderModule({ code: texts[i] });
    const layout = (told: Way['told']) => (told === 'auto' ? told : device.createPipelineLayout({ bindGroupLayouts: told.map((i) => device.createBindGroupLayout({ entries: groups[i] })) }));
    let until = -Infinity;
    const workOut = async (some: Way[], atOnce: () => number | undefined, most: number) => {
      const going = new Set<Promise<unknown>>();
      for (const { vertex, fragment, told, rest: { corners, pixels, ...rest } } of some) {
        // there may be a hurry by now, or none any more
        while (going.size >= (atOnce() ?? (this.aside ? most : 1))) await Promise.race(going);
        if (!atOnce() && !this.aside && performance.now() > until) {
          await quiet();
          until = performance.now() + TURN_MS;
        }
        if (stopped()) break;
        const alone = !going.size;
        const asked = performance.now();
        const since = () => performance.now() - asked;
        device.pushErrorScope('validation');
        const made = device.createRenderPipelineAsync({ ...rest, layout: layout(told), vertex: { ...corners, module: module(vertex) }, ...(pixels && { fragment: { ...pixels, module: module(fragment!) } }) });
        const one: Promise<unknown> = Promise.allSettled([device.popErrorScope().then(since), made]).then(([answered]) => {
          going.delete(one);
          // it had an answer to the next question long before it was done with this one, which it was doing alone
          if (alone && since() > 30 && answered.status === 'fulfilled' && answered.value < since() / 5) this.aside = true;
        });
        going.add(one);
      }
      await Promise.all(going);
    };
    await workOut(ways.slice(0, always), atOnce, AT_ONCE);
    // nobody waits for these, nor are they to get in the way
    return { others: workOut(ways.slice(always), () => undefined, 1) };
  }
}
