/** A closed road drawn from corner to corner, each one rounded: for a route that has to go to particular places. */

/** a corner, and how wide it's rounded (m): less where the next corner is too close for it. 0 leaves it as it is */
export type Corner = [x: number, z: number, radius: number];

/** The road as points along it, close together in the bends; the last one is the first again. */
export interface RoadLine {
  x: number[];
  z: number[];
  /** how far along the road each point is (m) */
  cum: number[];
  lengthM: number;
}

/** points round a bend are no further apart than this (m) */
const BEND_STEP_M = 2;

/**
 * The line starts at the first corner, which should be a point on a straight (radius 0). An `open` one ends at the last,
 * which should be too, instead of coming round to the first again.
 */
export function drawLine(corners: Corner[], open = false): RoadLine {
  const x: number[] = [];
  const z: number[] = [];
  const push = (a: number, b: number) => {
    x.push(a);
    z.push(b);
  };
  const n = corners.length;
  corners.forEach(([px, pz, radius], i) => {
    const [ax, az] = corners[(i + n - 1) % n];
    const [bx, bz] = corners[(i + 1) % n];
    const [la, lb] = [Math.hypot(ax - px, az - pz), Math.hypot(bx - px, bz - pz)];
    // unit directions back to the corner before and on to the next, and the angle between them
    const [ux, uz, vx, vz] = [(ax - px) / la, (az - pz) / la, (bx - px) / lb, (bz - pz) / lb];
    const angle = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
    if (open && (!i || i === n - 1)) return push(px, pz);
    if (!radius || angle > Math.PI - 1e-3) return push(px, pz);
    // the bend starts and ends this far from the corner, within the nearer half of each side
    const cut = Math.min(radius / Math.tan(angle / 2), la * 0.495, lb * 0.495);
    const r = cut * Math.tan(angle / 2);
    const mid = Math.hypot(ux + vx, uz + vz);
    const out = r / Math.sin(angle / 2);
    const [cx, cz] = [px + ((ux + vx) / mid) * out, pz + ((uz + vz) / mid) * out];
    const from = Math.atan2(pz + uz * cut - cz, px + ux * cut - cx);
    let turn = Math.atan2(pz + vz * cut - cz, px + vx * cut - cx) - from;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    const k = Math.max(6, Math.ceil((Math.abs(turn) * r) / BEND_STEP_M));
    for (let j = 0; j <= k; j++) push(cx + Math.cos(from + (turn * j) / k) * r, cz + Math.sin(from + (turn * j) / k) * r);
  });
  if (!open) push(x[0], z[0]);
  const cum = [0];
  for (let i = 1; i < x.length; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
  return { x, z, cum, lengthM: cum[cum.length - 1] };
}

/** How far along the road the point nearest to (px, pz) is (m). */
export function nearestAlong({ x, z, cum }: RoadLine, px: number, pz: number): number {
  let best = Infinity;
  let d = 0;
  for (let i = 1; i < x.length; i++) {
    const [ex, ez] = [x[i] - x[i - 1], z[i] - z[i - 1]];
    const t = Math.max(0, Math.min(1, ((px - x[i - 1]) * ex + (pz - z[i - 1]) * ez) / (ex * ex + ez * ez || 1)));
    const off = Math.hypot(px - x[i - 1] - ex * t, pz - z[i - 1] - ez * t);
    if (off < best) [best, d] = [off, cum[i - 1] + (cum[i] - cum[i - 1]) * t];
  }
  return d;
}

/** `n` points spread evenly along the whole line, starting at its start. */
export function resample({ x, z, cum, lengthM }: RoadLine, n: number) {
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  for (let i = 0, k = 1; i < n; i++) {
    const at = (i / n) * lengthM;
    while (cum[k] < at) k++;
    const t = (at - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    xs[i] = x[k - 1] + (x[k] - x[k - 1]) * t;
    zs[i] = z[k - 1] + (z[k] - z[k - 1]) * t;
  }
  return { xs, zs };
}

/** `n` + 1 points spread evenly along the whole of an open line, its two ends among them. */
export function resampleOpen(line: RoadLine, n: number) {
  const { xs, zs } = resample(line, n);
  const last = line.x.length - 1;
  return { xs: Float32Array.of(...xs, line.x[last]), zs: Float32Array.of(...zs, line.z[last]) };
}
