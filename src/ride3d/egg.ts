/** The egg that people (weeble.ts) and their clothes (outfits.ts) are made from: one unit tall, on y = 0. */
import * as THREE from 'three/webgpu';

/** how far out everyone's widest part reaches, of their height: no wider than the rider's bars */
export const WIDE = 0.25;
/** how far up it is widest, and where the clothes end and the face begins, of its height */
export const WAIST = 0.36;
export const NECK = 0.57;

/** how far out the egg reaches at height `y` (0…1) */
export const reach = (y: number) => {
  const u = y < WAIST ? (WAIST - y) / WAIST : (y - WAIST) / (1 - WAIST);
  return WIDE * Math.sqrt(Math.max(0, 1 - u * u));
};

/** The part of the egg from `from` to `to`, `grow` times as wide, smooth all over. `turn` is where it starts and how far round it goes, from the front (+z), and `sides` how many it would have all the way round. */
export function slice(from: number, to: number, rings: number, grow = 1, turn: [number, number] = [0, Math.PI * 2], sides = 14) {
  const pts = Array.from({ length: rings + 1 }, (_, i) => {
    const y = from + ((to - from) * i) / rings;
    return new THREE.Vector2(reach(y) * grow, y);
  });
  const g = new THREE.LatheGeometry(pts, Math.max(3, Math.round((sides * turn[1]) / (Math.PI * 2))), ...turn);
  const [pos, nor] = [g.getAttribute('position'), g.getAttribute('normal')];
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) - WAIST;
    // square to an egg, so slices meet without a crease
    n.set(pos.getX(i) / WIDE ** 2, h / (h < 0 ? WAIST : 1 - WAIST) ** 2, pos.getZ(i) / WIDE ** 2).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}
