/**
 * Shaders read a picture through a view of it, and it's drawn into through one too. For every view, Safari notes each frame that it's
 * used in, and it forgets none of them before the view itself goes: that was 150 MB after half an hour's ride, and ever more. So none
 * is used for long here: now and then another one of the same takes its place.
 *
 * WebKit has put this right since. Once nobody has a Safari from before that any more, this can go.
 */

/** for how many frames something is used */
export const FRAMES = 600;

/** what's used in place of a view */
interface View {
  now: GPUTextureView;
  since: number;
  another(): GPUTextureView;
}

/** what's used in place of a group of things that shaders are given, some of them views. If there's nothing, that's yet to be made */
interface Group {
  readonly how: { label?: string; layout: GPUBindGroupLayout; entries: GPUBindGroupEntry[] };
  now?: GPUBindGroup;
}

export class Views {
  private frame = 0;
  private views = new WeakMap<object, View>();
  private groups = new WeakMap<GPUBindGroup, Group>();
  /** the groups in use, from the oldest on. They aren't kept by that: a picture takes up its room for as long as there's a group with it */
  private line: { group: WeakRef<Group>; since: number }[] = [];
  private make: (how: GPUBindGroupDescriptor) => GPUBindGroup;
  /** have the card do as it did before */
  readonly leave: () => void;

  constructor(device: GPUDevice) {
    const { createTexture, createBindGroup } = device;
    this.leave = () => void Object.assign(device, { createTexture, createBindGroup });
    this.make = createBindGroup.bind(device);
    device.createTexture = (how) => this.watch(createTexture.call(device, how));
    device.createBindGroup = (how) => {
      const now = this.make(how);
      const { label, layout } = how;
      const entries = [...how.entries];
      if (entries.some(({ resource }) => this.views.has(resource))) {
        const group = { how: { label, layout: layout as GPUBindGroupLayout, entries }, now };
        this.groups.set(now, group);
        this.queue(group);
      }
      return now;
    };
  }

  /** Know all views of a picture, and how to get another one of the same. */
  private watch(picture: GPUTexture) {
    const { createView } = picture;
    picture.createView = (how) => {
      // whoever asks may go on to change that
      const same = { ...how };
      const another = () => createView.call(picture, same);
      const now = another();
      this.views.set(now, { now, since: this.frame, another });
      return now;
    };
    return picture;
  }

  /** What to draw with in place of this. */
  group(g: GPUBindGroup) {
    const group = this.groups.get(g);
    return group ? (group.now ??= this.another(group)) : g;
  }

  /** Have that be drawn into through what's used in place of its views. */
  into(d: GPURenderPassDescriptor) {
    for (const c of d.colorAttachments) {
      if (!c) continue;
      c.view = this.view(c.view);
      if (c.resolveTarget) c.resolveTarget = this.view(c.resolveTarget);
    }
    const { depthStencilAttachment: depth } = d;
    if (depth) depth.view = this.view(depth.view);
    return d;
  }

  /** Another frame has been handed over. At most one group is to be made anew for the next, as it takes a moment. */
  next() {
    this.frame++;
    const [oldest] = this.line;
    if (!oldest || this.frame - oldest.since < FRAMES) return;
    this.line.shift();
    const group = oldest.group.deref();
    // if it isn't drawn any more, it doesn't hold on to old views either
    if (group) group.now = undefined;
  }

  private another(group: Group) {
    const { label, layout, entries } = group.how;
    this.queue(group);
    return this.make({ label, layout, entries: entries.map(({ binding, resource }) => ({ binding, resource: this.view(resource) })) });
  }
  private queue(group: Group) {
    this.line.push({ group: new WeakRef(group), since: this.frame });
  }

  /** If that's a view, what to use in its place. */
  private view<T extends object>(x: T) {
    const v = this.views.get(x);
    if (!v) return x;
    if (this.frame - v.since >= FRAMES) {
      v.now = v.another();
      v.since = this.frame;
      // it takes the place of the last one where that's drawn into
      this.views.set(v.now, v);
    }
    return v.now as object as T;
  }
}
