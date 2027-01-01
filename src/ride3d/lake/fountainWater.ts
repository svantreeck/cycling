/**
 * The water of the town's fountain: sheets that come off the rim of each bowl and tear into strands as they fall, a jet that
 * goes up and comes down in a veil, arcs in from the edge of the basin, and foam that drifts off from where it all lands.
 * It's drawn as the waterfalls are (waterfall.ts), only smaller, and you see through between the strands.
 */
import * as THREE from 'three/webgpu';
import { cover } from '../groundCover';
import { extend } from '../shaders';
import { attribute, clamp, diffuseColor, float, mix, paint, positionLocal, smoothstep, sqrt, uv, vec2, type Val } from '../tsl';
import { clockNode, type Clock } from '../water';

const TURN = Math.PI * 2;
/** how fast it leaves a rim (m/s), and how much faster with each second: slower than real water, which would be a blur */
const [STARTS, FASTER] = [0.7, 5];
/** the widest strands are this wide (m). Round something there's a whole number of them, or there would be a seam */
const WIDE_M = 6;

const COLORS = {
  day: { glass: '#8fd0e6', shade: '#c4e6f2', white: '#ffffff', pool: '#4fb0d0', deep: '#3793b8', glow: '#34555f' },
  dusk: { glass: '#9aa0c8', shade: '#cdb6d8', white: '#f8e6ee', pool: '#8292ba', deep: '#6a76a4', glow: '#57486a' },
};

/** the bowls, from the top: how high the water in each stands, how far out it goes, and where what falls from above lands in it (m from the middle) */
const POOLS = [
  { y: 7.33, r: 2.06, lands: 1.35 },
  { y: 4.66, r: 4.32, lands: 2.85 },
  { y: 1.43, r: 8.5, lands: 5.55 },
] as const;
/** the top of the jet */
const JET_M = 12.3;

/** a path the water takes, and how long it has been on its way at each point of it (s) */
interface Way {
  points: { r: number; y: number; ago: number }[];
}
/** from `r0` out over a rim at `y0` and down into the pool at `y1`, `r1` from the middle */
function over(r0: number, rim: number, y0: number, r1: number, y1: number, steps: number): Way {
  const falls = y0 - y1;
  const long = (Math.sqrt(STARTS ** 2 + 2 * FASTER * falls) - STARTS) / FASTER;
  const points = [{ r: r0, y: y0 - 0.05, ago: -(rim - r0) / STARTS }, { r: (r0 + rim) / 2, y: y0 + 0.02, ago: -(rim - r0) / 2 / STARTS }];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * long;
    points.push({ r: rim + (r1 - rim) * (t / long), y: y0 - STARTS * t - (FASTER * t * t) / 2, ago: t });
  }
  return { points };
}

/** All of it in one shape. Each corner says how far along the sheet it is (m), how long ago the water there set off (s), how torn it is, 0…1, and how thick. */
class Falling {
  private at: number[] = [];
  private out: number[] = [];
  private fall: number[] = [];
  private index: number[] = [];

  /** a row of corners after another, with faces between the two */
  private strip(rows: number, columns: number, corner: (i: number, j: number) => { p: THREE.Vector3; n: THREE.Vector3; fall: [along: number, ago: number, torn: number, thick: number] }) {
    const from = this.at.length / 3;
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j < rows; j++) {
        const { p, n, fall } = corner(i, j);
        this.at.push(p.x, p.y, p.z);
        this.out.push(n.x, n.y, n.z);
        this.fall.push(...fall);
        if (!i || !j) continue;
        const k = from + i * rows + j;
        this.index.push(k - rows - 1, k - rows, k - 1, k - 1, k - rows, k);
      }
  }

  /** a sheet all the way round */
  round({ points }: Way, columns: number, torn: (share: number) => number, thick = 1) {
    const widest = Math.max(...points.map(({ r }) => r));
    const wide = Math.max(1, Math.round((TURN * widest) / WIDE_M)) * WIDE_M;
    const last = points[points.length - 1].ago;
    this.strip(points.length, columns, (i, j) => {
      const a = (i / columns) * TURN;
      const { r, y, ago } = points[j];
      // no two parts of it come quite as far out
      const own = r * (1 + 0.012 * Math.sin(a * 5 + 1) + 0.01 * Math.sin(a * 11));
      const way = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      return { p: way.clone().multiplyScalar(own).setY(y), n: way.clone().setY(0.35).normalize(), fall: [(i / columns) * wide, ago, torn(Math.max(0, ago / last)), thick] };
    });
  }

  /** a jet as thin as a rope */
  rope(at: (u: number) => THREE.Vector3, steps: number, sides: number, thick: number, seconds: number, seed: number) {
    const aside = at(1).sub(at(0)).cross(new THREE.Vector3(0, 1, 0)).normalize();
    this.strip(steps + 1, sides, (i, j) => {
      const u = j / steps;
      const a = (i / sides) * TURN;
      const along = at(Math.min(1, u + 0.02)).sub(at(Math.max(0, u - 0.02))).normalize();
      const n = aside.clone().multiplyScalar(Math.cos(a)).addScaledVector(along.cross(aside), Math.sin(a));
      return { p: at(u).addScaledVector(n, thick * (0.55 + 0.75 * u)), n, fall: [seed + (i / sides) * 0.5, u * seconds, 0.35 + 0.65 * u, 1.2 - 0.35 * u] };
    });
  }

  shape() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.out, 3));
    g.setAttribute('fall', new THREE.Float32BufferAttribute(this.fall, 4));
    g.setIndex(this.index);
    return g;
  }
}

function falling(clock: Clock, dusk: boolean, low: boolean): THREE.Mesh {
  const c = COLORS[dusk ? 'dusk' : 'day'];
  const f = new Falling();
  const fine = low ? 1 : 2;
  const [top, middle, basin] = POOLS;
  f.round(over(1.95, 2.44, 7.39, middle.lands, middle.y, 8), 24 * fine, (k) => k);
  f.round(over(4.3, 4.93, 4.72, basin.lands, basin.y, 10), 40 * fine, (k) => k);
  // the jet: up, slower and slower, and down again in a veil
  const up = JET_M - top.y;
  const rises = Array.from({ length: 7 }, (_, i) => i / 6).map((u) => ({ r: 0.16 + 0.2 * u ** 3, y: top.y + up * (1 - (1 - u) ** 2), ago: u * 1.1 }));
  f.round({ points: rises }, 6 * fine, () => 0.3, 1.5);
  const falls = Array.from({ length: 9 }, (_, i) => i / 8).map((u) => ({ r: 0.2 + 1.15 * u ** 0.7, y: JET_M - up * u * u, ago: 1.1 + u * 1.25 }));
  f.round({ points: falls }, 12 * fine, (k) => 0.55 + 0.45 * k, 0.82);
  const ARCS = 12;
  for (let i = 0; i < ARCS; i++) {
    const a = (i / ARCS) * TURN;
    f.rope((u) => new THREE.Vector3(Math.cos(a) * (8.3 - u * 2.9), basin.y + 0.06 + 9 * u * (1 - u), Math.sin(a) * (8.3 - u * 2.9)), low ? 8 : 14, 5, 0.1, 1.5, i * 1.9);
  }

  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: c.glow, transparent: true, depthWrite: false });
  extend(mat, `fountain ${dusk}`, {
    evenly: true,
    colored() {
      const [along, ago, torn, thick]: Val[] = ((v: Val) => [v.x, v.y, v.z, v.w])(attribute('fall', 'vec4'));
      // what's here now set off so long ago, and still looks as it did then
      const went = clockNode(clock).sub(ago).toVar();
      const look = (times: number, sec: number, by = 0): Val => cover(vec2(along.mul(times / WIDE_M).add(by), went.div(-sec))).a;
      const [ropes, threads] = [look(2, 4.4).toVar(), look(5, 2.7, 0.37).toVar()];
      const body = ropes.mul(0.5).add(threads.mul(0.5)).add(thick.sub(1).mul(0.4)).toVar();
      const white = smoothstep(0.42, 0.62, body.add(torn.mul(0.06)));
      diffuseColor.rgb.assign(mix(mix(paint(c.glass), paint(c.shade), smoothstep(0.35, 0.6, threads)), paint(c.white), white.mul(torn.mul(0.5).add(0.5))));
      // whole at the rim, and more and more holes in it further on
      const least = mix(0, 0.47, smoothstep(0.08, 0.75, torn)).toVar();
      diffuseColor.a.assign(smoothstep(least, least.add(0.16), body).mul(mix(0.8, 0.95, white)));
    },
  });
  return new THREE.Mesh(f.shape(), mat);
}

/** The water that stands in the bowls: it runs out from under what falls into it, with foam on it there. */
function pools(clock: Clock, dusk: boolean, low: boolean): THREE.Mesh {
  const c = COLORS[dusk ? 'dusk' : 'day'];
  const [at, map, index]: number[][] = [[], [], []];
  const columns = low ? 24 : 48;
  for (const { y, r, lands } of POOLS) {
    const from = at.length / 3;
    for (let i = 0; i <= columns; i++) {
      const a = (i / columns) * TURN;
      // how far it is from where the water lands, either way
      [0.3, lands, r].forEach((out) => {
        at.push(Math.cos(a) * out, y, Math.sin(a) * out);
        map.push(out - lands, r - lands);
      });
      for (let j = 0; i && j < 2; j++) {
        const k = from + i * 3 + j;
        index.push(k - 3, k, k - 2, k - 2, k, k + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(map, 2));
  g.setIndex(index);
  const mat = new THREE.MeshLambertMaterial({ emissive: c.glow, emissiveIntensity: 0.4 });
  extend(mat, `fountain pools ${dusk}`, {
    colored() {
      const time = clockNode(clock);
      const spot = positionLocal.xz.toVar();
      const out = sqrt(spot.dot(spot)).max(0.01).toVar();
      const past = uv().x.toVar();
      // away from where it lands: outward beyond it, and inward before
      const way = spot.div(out).mul(smoothstep(-0.3, 0.3, past).mul(2).sub(1)).toVar();
      // it's carried along for a while, and two of those take turns, or it would be drawn out longer and longer
      const layer = (by: number, wide: number, speed: number): Val => {
        const t = time.div(2.4).add(by).fract();
        return cover(spot.sub(way.mul(t.mul(2.4 * speed))).div(wide).add(by * 0.37)).a.mul(t.mul(2).sub(1).abs().oneMinus());
      };
      const drifts = (wide: number, speed: number): Val => layer(0, wide, speed).add(layer(0.5, wide, speed));
      const [ripples, flakes] = [drifts(5.3, 0.5).toVar(), drifts(2.9, 0.8).toVar()];
      const near = clamp(past.abs().div(uv().y.max(0.5)).oneMinus(), 0, 1).toVar();
      const water = mix(paint(c.deep), paint(c.pool), smoothstep(0.35, 0.62, ripples)).toVar();
      water.assign(mix(water, paint(c.shade), smoothstep(0.56, 0.68, ripples.mul(0.6).add(flakes.mul(0.4))).mul(0.55)));
      const least = mix(0.78, 0.3, near.mul(near));
      const foam = smoothstep(least, least.add(0.14), flakes).mul(smoothstep(0, 0.3, near));
      diffuseColor.rgb.assign(mix(water, paint(c.white), float(0.92).mul(foam)));
    },
  });
  return new THREE.Mesh(g, mat);
}

/** Everything of the fountain that's water, about its middle. */
export const fountainWater = (clock: Clock, dusk: boolean, low: boolean): { pools: THREE.Mesh; falling: THREE.Mesh } => ({ pools: pools(clock, dusk, low), falling: falling(clock, dusk, low) });
