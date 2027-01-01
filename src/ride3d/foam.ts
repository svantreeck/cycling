/** Where a river runs white, round boulders and the piers of its bridges: a map of that for its shader to read (water.ts). */
import * as THREE from 'three/webgpu';

/** the map's points along the river, and across it */
const [LONG, WIDE] = [4096, 48];
/** foam lies round a stone for this far (m) */
const ROUND_M = 1.1;

export class FoamMap {
  readonly map: THREE.DataTexture;
  private much = new Uint8Array(LONG * WIDE);

  /** for a river so many meters long, to `half` meters either side of its middle */
  constructor(
    readonly lengthM: number,
    readonly half: number,
  ) {
    this.map = new THREE.DataTexture(this.much, LONG, WIDE, THREE.RedFormat);
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  /**
   * Foam round something that stands `s` meters down the river and `y` right of its middle, and is `r` wide to each side,
   * and in its wake for so many meters down from there.
   */
  stone(s: number, y: number, r: number, wake: number) {
    const reach = r + ROUND_M;
    this.add(s, y, [reach, wake + r], reach + wake * 0.14, (down, off) => {
      const round = 1 - Math.max(0, Math.hypot(down, off) - r) / ROUND_M;
      // it trails off in two lines that spread apart, with less between them
      const [t, spread] = [down / wake, r + down * 0.12];
      if (t <= 0 || t >= 1) return round;
      const line = Math.exp(-(((Math.abs(off) - spread + r / 4) / (0.45 + t / 2)) ** 2));
      return Math.max(round, Math.max(line * 0.85, Math.abs(off) < spread ? 0.55 : 0) * (1 - t) ** 0.8);
    });
  }

  /** A streak of it, so many meters long. */
  streak(s: number, y: number, long: number, wide: number, much: number) {
    const { i0, i1, j0, j1, downAt, offAt } = this.within(s, y, [0, long], wide * 2.5);
    // it's as much as there is so far along it, times what there is so far across it: each of those is worked out once
    const along = new Float64Array(Math.max(0, i1 - i0 + 1));
    for (let i = i0; i <= i1; i++) along[i - i0] = much * Math.sin(Math.PI * Math.min(1, Math.max(0, downAt(i) / long)));
    for (let j = j0; j <= j1; j++) {
      const across = Math.exp(-((offAt(j) / wide) ** 2));
      for (let i = i0; i <= i1; i++) this.most(j * LONG + i, along[i - i0] * across);
    }
    this.map.needsUpdate = true;
  }

  /** Have at least as much as `much` says from `up` meters above a spot to `down` below it, and `wide` to each side. */
  private add(s: number, y: number, along: [number, number], wide: number, much: (down: number, off: number) => number) {
    const { i0, i1, j0, j1, downAt, offAt } = this.within(s, y, along, wide);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.most(j * LONG + i, much(downAt(i), offAt(j)));
    this.map.needsUpdate = true;
  }

  private most(k: number, much: number) {
    this.much[k] = Math.max(this.much[k], Math.min(255, 255 * much));
  }

  /** The map's points round a spot, and how far down the river from it and right of it each is (m). */
  private within(s: number, y: number, [up, down]: [number, number], wide: number) {
    const [longs, wides] = [LONG / this.lengthM, WIDE / this.half / 2];
    const [i0, i1] = [Math.max(0, Math.floor((s - up) * longs)), Math.min(LONG - 1, Math.ceil((s + down) * longs))];
    const [j0, j1] = [Math.max(0, Math.floor((y - wide + this.half) * wides)), Math.min(WIDE - 1, Math.ceil((y + wide + this.half) * wides))];
    return { i0, i1, j0, j1, downAt: (i: number) => (i + 0.5) / longs - s, offAt: (j: number) => (j + 0.5) / wides - this.half - y };
  }
}
