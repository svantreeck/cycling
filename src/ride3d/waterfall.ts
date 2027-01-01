/**
 * A waterfall: clear where it bends over the lip, then white strands that stretch and tear apart as they speed up, with the
 * wet rock dark between them, foam that drifts off from where they land, and mist over that. It's one smooth sheet: the
 * strands are worked out for each pixel.
 */
import * as THREE from 'three/webgpu';
import { nearOnly } from './far';
import { cover } from './groundCover';
import { rng } from './kit';
import { onTop } from './roadSurface';
import { extend, standAside } from './shaders';
import { abs, attribute, cameraPosition, clamp, diffuseColor, Discard, dot, max, mix, normalize, normalWorld, paint, positionWorld, pow, smoothstep, sqrt, uv, varying, vec2, type Val } from './tsl';
import { clockNode, type Clock } from './water';

interface Fall {
  /** a spot so far along the lip from its middle, and so far out from the rock (m) */
  at: (along: number, out: number, y: number) => THREE.Vector3;
  /** half as wide as it is (m) */
  half: number;
  /** how high its lip is, and the water it falls into */
  top: number;
  foot: number;
  /** its front from the lip down: how far out, and how far down as a share of it all */
  front: readonly (readonly [out: number, down: number])[];
  /** how far the foam drifts out, and to either side (m) */
  foam: readonly [out: number, beside: number];
  /** how much lower the water is for each meter out from there, if it runs on */
  slope?: number;
  /** how big the clouds of mist are (m), and how many */
  mist: { size: number; n: number };
  clock: Clock;
  dusk: boolean;
  low: boolean;
}

/** how fast it goes over the lip (m/s), and how much faster with each second: slower than real water, which would be a blur */
const [STARTS, FASTER] = [2.2, 5.5];
/** there's a column of corners this often (m), and a row at each of these shares of the way down */
const COLUMN_M = 0.9;
const ROWS = [0, 0.006, 0.014, 0.03, 0.06, 0.11, 0.18, 0.3, 0.45, 0.6, 0.8, 1.01];
/** parts of it stand out from the rest by up to this much, and its ends turn back to the rock over so many meters (m) */
const BULGES_M = 0.9;
const TURNS_M = 2.2;

/** from this far off the mist is lost in the haze, and the foam too thin a line to see (m) */
const MIST_SEEN_M = 4000;
const FOAM_SEEN_M = 2500;

const COLORS = {
  day: { glass: '#5aa9c4', shade: '#a5d0e2', white: '#ffffff', rock: '#46545a', glow: '#33505c' },
  dusk: { glass: '#7d7fa8', shade: '#b79cc6', white: '#f6e2ea', rock: '#3f3a4c', glow: '#3c2e48' },
};
const colorsOf = ({ dusk }: Fall) => COLORS[dusk ? 'dusk' : 'day'];

/** What a fall measures is said at each corner of it, so that all of them share their shaders. */
const measures = (type: 'vec2' | 'vec3'): Val => varying(attribute('measures', type));

/** Falling water at a place along it and down from its lip (m). Its `measures` are that way down as a share of it all, and half its width (m). */
function strands(f: Fall): () => void {
  const c = colorsOf(f);
  return () => {
    const along = uv().x;
    const down = max(uv().y, 0).toVar();
    // what's here now went over the lip so long ago (s), and still looks as it did then
    const ago = sqrt(down.mul(2 * FASTER).add(STARTS ** 2)).sub(STARTS).div(FASTER);
    const went = clockNode(f.clock).sub(ago).toVar();
    const look = (wide: number, sec: number, by = 0): Val => cover(vec2(along.div(wide).add(by), went.div(-sec))).a;
    const [sheets, ropes, threads] = [look(31, 4.6).toVar(), look(9.5, 2.9, 0.37).toVar(), look(3.3, 1.7, 0.71).toVar()];
    const body = sheets.mul(0.26).add(ropes.mul(0.42)).add(threads.mul(0.32)).toVar();
    const { x: part, y: half } = measures('vec2');
    const torn = smoothstep(0.02, 0.45, part).toVar();
    // its ends are frayed
    Discard(half.sub(abs(along)).lessThan(ropes.mul(0.6).add(threads.mul(0.9)).mul(torn.mul(0.9).add(0.25))));
    const clear = mix(paint(c.glass), paint(c.shade), smoothstep(0.4, 0.68, ropes.mul(0.5).add(threads.mul(0.5))));
    const falling = mix(mix(paint(c.rock), paint(c.shade), smoothstep(0.35, 0.45, body)), paint(c.white), smoothstep(0.45, 0.6, body)).toVar();
    // the strands lie one over another
    falling.mulAssign(smoothstep(0.3, 0.6, threads).mul(0.16).add(0.86));
    // it breaks up into spray toward the foot
    const spray = smoothstep(0.55, 1, part).mul(0.75);
    diffuseColor.rgb.assign(mix(mix(clear, falling, torn), paint(c.white), spray.mul(smoothstep(0.25, 0.6, body))));
  };
}

function sheet(f: Fall): THREE.Mesh {
  const { at, half, top, foot, front, low } = f;
  const drop = top - foot;
  const columns = Math.max(6, Math.round((half * 2) / (COLUMN_M * (low ? 2 : 1))));
  const last = front[front.length - 1];
  const outAt = (down: number) => {
    const k = Math.max(1, front.findIndex(([, d]) => d >= down));
    const [[a, da], [b, db]] = [front[k - 1], front[k]];
    return a + ((b - a) * (down - da)) / (db - da);
  };
  const [pos, map, measured, idx]: number[][] = [[], [], [], []];
  for (let i = 0; i <= columns; i++) {
    const along = (i / columns - 0.5) * 2 * half;
    const bulge = 0.5 + 0.26 * (Math.sin(along * 0.61 + 1) + 0.6 * Math.sin(along * 1.37 + 2.2) + 0.3 * Math.sin(along * 2.3));
    const turn = 1 - Math.min(1, (half - Math.abs(along)) / TURNS_M);
    ROWS.forEach((down, j) => {
      const out = outAt(Math.min(down, last[1])) + bulge * BULGES_M * Math.min(1, down * 5) - turn * turn * 1.6;
      pos.push(...at(along, out, top - down * drop).toArray());
      map.push(along, down * drop);
      measured.push(down, half);
      if (!i || !j) return;
      const k = i * ROWS.length + j;
      idx.push(k - ROWS.length - 1, k - ROWS.length, k - 1, k - 1, k - ROWS.length, k);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(map, 2));
  g.setAttribute('measures', new THREE.Float32BufferAttribute(measured, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: colorsOf(f).glow });
  const mesh = new THREE.Mesh(g, extend(mat, `falling ${f.dusk}`, { colored: strands(f) }));
  mesh.receiveShadow = !low;
  return mesh;
}

/** The foam on the water round its foot, which drifts away from it in flakes. Its `measures` are half the width of the fall, and how far the foam gets out and to either side (m). */
function churn(f: Fall): THREE.Mesh {
  const { at, half, foot, front, foam: [foam, beside], slope = 0 } = f;
  const from = front[front.length - 1][0] - 1.5;
  const wide = half + beside;
  const g = new THREE.BufferGeometry();
  const four = [[-wide, 0], [wide, 0], [-wide, foam], [wide, foam]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(four.flatMap(([along, out]) => at(along, from + out, foot + 0.07 - slope * out).toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(four.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(four.flat(), 2));
  g.setAttribute('measures', new THREE.Float32BufferAttribute(four.flatMap(() => [half, foam, beside]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const mat = new THREE.MeshLambertMaterial({ color: colorsOf(f).white, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...onTop(1) });
  return new THREE.Mesh(
    g,
    extend(mat, 'churning', {
      evenly: true,
      colored() {
        const [along, out] = [uv().x, uv().y];
        const time = clockNode(f.clock);
        const flakes = cover(vec2(along.div(23), out.sub(time.mul(1.5)).div(21))).a.mul(0.55).add(cover(vec2(along.div(7.3), out.sub(time.mul(2.1)).div(6.1))).a.mul(0.45));
        const { x: wide, y: far, z: aside } = measures('vec3');
        const past = max(abs(along).sub(wide), 0).div(aside);
        const much = clamp(out.div(far).add(past.mul(past)).oneMinus(), 0, 1).toVar();
        const least = mix(0.72, 0.22, much);
        diffuseColor.a.assign(smoothstep(least, least.add(0.14), flakes).mul(smoothstep(0, 0.25, much)).mul(smoothstep(0, 1.6, out)).mul(0.92));
      },
    }),
  );
}

/** Mist, in clouds without an edge: the more you see of one from the side, the clearer it is. */
function mist({ at, half, foot, front, mist: { size, n }, clock, dusk }: Fall): THREE.InstancedMesh {
  const rand = rng(317);
  const mat = new THREE.MeshBasicMaterial({ color: dusk ? '#e9d3e6' : '#ffffff', transparent: true, depthWrite: false });
  extend(mat, 'mist', {
    colored() {
      const facing = abs(dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld))));
      const rises = clockNode(clock).mul(0.9);
      const wisps = cover(vec2(positionWorld.x.add(positionWorld.z).div(41), positionWorld.y.sub(rises).div(37))).a;
      diffuseColor.a.assign(pow(facing, 4).mul(smoothstep(0.3, 0.72, wisps)).mul(0.34));
    },
  });
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), mat, n);
  const out = front[front.length - 1][0];
  for (let i = 0; i < n; i++) {
    const s = size * (0.6 + rand() * 0.8);
    // lower toward either end
    const along = (rand() - 0.5) * 2 * half;
    const up = rand() ** 1.6 * size * 2.2 * (1 - (along / half) ** 2 * 0.6);
    clouds.setMatrixAt(i, new THREE.Matrix4().makeScale(s * 1.25, s, s * 1.25).setPosition(at(along, out + 1 + rand() * size * 1.4, foot + up)));
  }
  clouds.computeBoundingSphere();
  return clouds;
}

export function waterfall(f: Fall): THREE.Object3D[] {
  const { x, z } = f.at(0, 0, f.foot);
  const [water, foam] = [sheet(f), churn(f)];
  // no rider's shadow ever falls on them, and looking for one is most of what there'd be to work out
  for (const o of [water, foam]) standAside(o);
  return [water, nearOnly(foam, { x, z, within: FOAM_SEEN_M }), nearOnly(mist(f), { x, z, within: MIST_SEEN_M })];
}
