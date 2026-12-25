/** Finds what is near a spot without looking at everything there is: things are filed under each square of land they reach. */

const none: never[] = [];

export class Near<T extends { x: number; z: number }> {
  private squares = new Map<number, T[]>();

  /** `reach` says how far from its middle a thing matters (m); `wide` is the side of a square */
  constructor(
    private reach: (t: T) => number,
    things: Iterable<T> = none,
    private wide = 64,
  ) {
    for (const t of things) this.add(t);
  }

  add(t: T) {
    const [r, w] = [this.reach(t), this.wide];
    for (let j = Math.floor((t.z - r) / w); j <= Math.floor((t.z + r) / w); j++)
      for (let i = Math.floor((t.x - r) / w); i <= Math.floor((t.x + r) / w); i++) {
        const list = this.squares.get(key(i, j));
        if (list) list.push(t);
        else this.squares.set(key(i, j), [t]);
      }
  }

  /** Everything that may reach a spot, and some that doesn't, in the order it was added. */
  at(x: number, z: number): readonly T[] {
    return this.squares.get(key(Math.floor(x / this.wide), Math.floor(z / this.wide))) ?? none;
  }
}

const key = (i: number, j: number) => (i + 100_000) * 200_003 + j + 100_000;
