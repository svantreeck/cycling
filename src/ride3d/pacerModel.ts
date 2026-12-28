/** The pacer's body: a plain road bike and helmet, the same whatever you ride, in a kit that isn't like yours. */
import * as THREE from 'three/webgpu';
import { levelGear, type Look, type Self } from '../game/look';
import { lively } from './effects';
import { RiderModel } from './rider';
import { fuse } from './riderParts';
import { extend } from './shaders';
import { Discard, speckle, uniform } from './tsl';

/** bright enough to follow at dusk; the second is for riders whose own kit is much like the first */
const KITS = ['#ff8a1f', '#19b5c9'];
/** kits closer in hue than this (0…0.5) look alike from behind */
const ALIKE = 0.09;

/** The pacer's kit color, next to the rider's own. */
export function pacerKit(kitColor: string): string {
  const hsl = { h: 0, s: 0, l: 0 };
  const [mine, first] = [kitColor, KITS[0]].map((c) => ({ ...new THREE.Color(c).getHSL(hsl, THREE.SRGBColorSpace) }));
  const apart = Math.abs(mine.h - first.h);
  return mine.s > 0.25 && Math.min(apart, 1 - apart) < ALIKE ? KITS[1] : KITS[0];
}

/** the gear of this level: a white road bike, spoked wheels and a vented helmet */
const PACER_LEVEL = 5;
const PACER_SELF: Self = { skin: '#a86d42', hair: '#1c1613', hairStyle: 'short' };

export class PacerModel {
  private rider: RiderModel;
  private there = uniform(0);
  /** the first frame draws them, all dissolved, so nothing's left to get ready when they turn up */
  private warm = false;

  constructor(theirs: Look) {
    this.rider = new RiderModel({ ...levelGear(PACER_LEVEL, pacerKit(theirs.kit)), ...PACER_SELF }, true);
    fuse(this.group);
    const done = new Set<THREE.Material>();
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || done.has(m)) return;
      done.add(m);
      lively(m);
      // they come and go pixel by pixel rather than see-through, which would need shaders of its own
      extend(m, 'dissolve', { colored: () => Discard(this.there.lessThan(1).and(speckle().greaterThanEqual(this.there))) });
    });
  }

  get group() {
    return this.rider.group;
  }

  update(dt: number, cadence: number, speed: number) {
    this.rider.update(dt, cadence, speed);
  }

  face(...how: Parameters<RiderModel['face']>) {
    this.rider.face(...how);
  }

  /** 0 (hidden) … 1 (all there) */
  setThere(there: number) {
    this.group.visible = there > 0 || !this.warm;
    this.warm = true;
    this.there.value = there;
  }
}
