/**
 * Finds the points of the roads round a spot. Building the world asks about more than a million spots, with some 150 points
 * round each. So points that follow each other are kept as one stretch of road: as they're all as far apart, how far off one
 * is says how many of the next can't be any nearer.
 */

/** the points are sorted into cells this big (m), and what's round a spot is in its own cell and so many more each way */
const CELL = 40;
const ROUND = 3;
/** all there is within this of a spot is round it (m) */
export const ROUND_M = CELL * ROUND;

const NONE = new Int32Array(0);

export class RoadPoints {
  private x0 = Infinity;
  private z0 = Infinity;
  private wide = 0;
  private tall = 0;
  /** what's in each cell: the first point of each stretch, and the one after its last */
  private cells: (number[] | undefined)[];
  /** the same for what's round each, worked out when first asked for */
  private rounds: (Int32Array | undefined)[];
  /** the last answer: spots next to each other are mostly asked about in turn, so it's a good one to start from */
  private last = -1;
  /** the first point of each road */
  private begins: Set<number>;

  /** `starts` is where in the points each road begins, and the end; `apart`, how far it is from one point to the next at the most (m) */
  constructor(
    private xs: Float32Array,
    private zs: Float32Array,
    starts: number[],
    readonly apart: number,
  ) {
    const cell = (at: number) => Math.floor(at / CELL);
    let [x1, z1] = [-Infinity, -Infinity];
    for (let i = 0; i < xs.length; i++) {
      this.x0 = Math.min(this.x0, cell(xs[i]) - ROUND);
      this.z0 = Math.min(this.z0, cell(zs[i]) - ROUND);
      x1 = Math.max(x1, cell(xs[i]) + ROUND);
      z1 = Math.max(z1, cell(zs[i]) + ROUND);
    }
    [this.wide, this.tall] = [x1 - this.x0 + 1, z1 - this.z0 + 1];
    this.cells = new Array(this.wide * this.tall);
    this.rounds = new Array(this.wide * this.tall);
    this.begins = new Set(starts);
    for (let i = 0; i < xs.length; i++) this.add((this.cells[this.cellAt(xs[i], zs[i])] ??= []), i, i + 1);
  }

  /** One more stretch after those: part of the last one, if it carries on along the same road. */
  private add(to: number[], from: number, end: number) {
    if (to.at(-1) === from && !this.begins.has(from)) to[to.length - 1] = end;
    else to.push(from, end);
  }

  /** The number of the cell a spot is in, or -1 if it has no points round it. */
  cellAt(x: number, z: number) {
    const [i, j] = [Math.floor(x / CELL) - this.x0, Math.floor(z / CELL) - this.z0];
    return i >= 0 && j >= 0 && i < this.wide && j < this.tall ? j * this.wide + i : -1;
  }

  /** The stretches round a spot: the first point of each, and the one after its last. */
  round(x: number, z: number): Int32Array {
    const cell = this.cellAt(x, z);
    return cell < 0 ? NONE : (this.rounds[cell] ??= this.gather(cell));
  }

  private gather(cell: number) {
    const { cells, wide, tall } = this;
    const [i, j] = [cell % wide, Math.floor(cell / wide)];
    const all: [number, number][] = [];
    for (let b = Math.max(0, j - ROUND); b <= Math.min(tall - 1, j + ROUND); b++)
      for (let a = Math.max(0, i - ROUND); a <= Math.min(wide - 1, i + ROUND); a++) {
        const of = cells[b * wide + a];
        if (of) for (let s = 0; s < of.length; s += 2) all.push([of[s], of[s + 1]]);
      }
    if (!all.length) return NONE;
    all.sort((a, b) => a[0] - b[0]);
    const joined: number[] = [];
    for (const [from, end] of all) this.add(joined, from, end);
    return Int32Array.from(joined);
  }

  /** Which of the points round a spot is the nearest, the first of those as near; -1 if there are none. Farther off than ROUND_M it may be another. */
  nearest(x: number, z: number) {
    const { xs, zs } = this;
    const round = this.round(x, z);
    if (!round.length) return -1;
    let at = this.last;
    let best = at < 0 ? Infinity : (xs[at] - x) ** 2 + (zs[at] - z) ** 2;
    let off = Math.sqrt(best);
    for (let s = 0; s < round.length; s += 2)
      for (let k = round[s]; k < round[s + 1]; ) {
        const d2 = (xs[k] - x) ** 2 + (zs[k] - z) ** 2;
        if (d2 < best || (d2 === best && k < at)) {
          best = d2;
          off = Math.sqrt(d2);
          at = k++;
        } else k += this.skip(Math.sqrt(d2), off);
      }
    this.last = at;
    return at;
  }

  /** From a point that's `d` off, how many on is the first that may be nearer than `off`? */
  skip(d: number, off: number) {
    return Math.max(1, Math.floor((d - off) / this.apart));
  }
}
