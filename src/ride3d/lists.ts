/** Long lists on the graphics card, and what's free in them: whatever is let go of makes room for something else. */

/** From where to where there's nothing (bytes). */
type Gap = [from: number, to: number];

export interface List {
  readonly buffer: GPUBuffer;
  readonly size: number;
  /** its place among those of its kind */
  readonly n: number;
  /** what's free in it, in order, and how much that is */
  readonly gaps: Gap[];
  left: number;
}
/** A piece of a list: from where on it's taken, and where in there something begins. */
export interface Room {
  list: List;
  from: number;
  at: number;
}

const startIn = ([from]: Gap, each: number) => Math.ceil(from / each) * each;
/** Which gap is long enough: the shortest of those, so that long ones are left for what's long, or -1. */
function gapIn({ gaps }: List, bytes: number, each: number) {
  let [best, least] = [-1, Infinity];
  for (let i = 0; i < gaps.length; i++) {
    const long = gaps[i][1] - gaps[i][0];
    if (long < least && startIn(gaps[i], each) + bytes <= gaps[i][1]) [best, least] = [i, long];
  }
  return best;
}

/** What takes more than this share of a list goes at the far end of a gap, and the rest at the near end: so what's free stays in long pieces, and there's room for the next long one. */
const LONG = 1 / 128;

/** All lists of one kind. */
export class Lists {
  readonly all: List[] = [];
  /** the one that something was last put in: what's needed together had better lie together */
  private last?: List;

  /** `size`: how long one is (bytes), unless something is longer yet */
  constructor(
    readonly size: number,
    private make: (size: number) => GPUBuffer,
  ) {}

  /** Take so many bytes in a row, from a multiple of `each` on, if there are. */
  take(bytes: number, each: number): Room | undefined {
    let l = this.last;
    let k = l ? gapIn(l, bytes, each) : -1;
    // or in the one with the most room
    if (k < 0)
      for (const other of this.all) {
        if (k >= 0 && other.left <= l!.left) continue;
        const i = gapIn(other, bytes, each);
        if (i >= 0) [l, k] = [other, i];
      }
    if (!l || k < 0) return;
    this.last = l;
    const gap = l.gaps[k];
    const [from, end] = gap;
    if (bytes > l.size * LONG) {
      const at = Math.floor((end - bytes) / each) * each;
      l.left -= end - at;
      if (at === from) l.gaps.splice(k, 1);
      else gap[1] = at;
      // there may be a little left behind it
      this.leave(l, at + bytes, end);
      return { list: l, from: at, at };
    }
    const at = startIn(gap, each);
    l.left -= at + bytes - from;
    if (at + bytes === end) l.gaps.splice(k, 1);
    else gap[0] = at + bytes;
    return { list: l, from, at };
  }

  /** That much of one is free again. */
  leave(l: List, from: number, to: number) {
    if (from === to) return;
    const { gaps } = l;
    l.left += to - from;
    let k = gaps.findIndex((g) => g[0] >= to);
    if (k < 0) k = gaps.length;
    const before = gaps[k - 1] as Gap | undefined;
    const after = gaps[k] as Gap | undefined;
    if (before?.[1] === from) {
      before[1] = to;
      if (after?.[0] !== to) return;
      before[1] = after[1];
      gaps.splice(k, 1);
    } else if (after?.[0] === to) after[0] = from;
    else gaps.splice(k, 0, [from, to]);
  }

  /** One more, with room for at least this many bytes in a row. */
  add(bytes: number) {
    const size = bytes > this.size ? Math.ceil(bytes / 256) * 256 : this.size;
    this.all.push({ buffer: this.make(size), size, n: this.all.length, gaps: [[0, size]], left: size });
  }

  dispose() {
    for (const { buffer } of this.all.splice(0)) buffer.destroy();
    this.last = undefined;
  }
}
