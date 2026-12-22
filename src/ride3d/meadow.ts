/** The ground up close: crisp colour edges instead of smooth blends, and grass and wildflowers by the road. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RouteId } from '../game/routes';
import { small } from './effects';
import { rng } from './kit';
import { bareness, flowerShare, grassHeight, grassShare, snowiness } from './looks';
import type { Wind } from './wind';

/**
 * Give each triangle one flat colour, from its last corner, instead of blending its three corners' colours: the same
 * faceted look as the trees and buildings, at no cost.
 */
export function crisp<M extends THREE.Material>(mat: M): M {
  mat.onBeforeCompile = (sh) => {
    // three.js passes vertex colours along in `vColor`, blended across the triangle unless it's declared flat
    sh.vertexShader = sh.vertexShader.replace('#include <color_pars_vertex>', 'flat out vec4 vColor;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_pars_fragment>', 'flat in vec4 vColor;');
  };
  return mat;
}

/**
 * Ground by water: crisp, with sand along the water's edge and mud under it, their edges following the height of the
 * ground (`above`, metres over the water at each corner) rather than its triangles.
 */
export function shoreline<M extends THREE.Material>(mat: M): M {
  crisp(mat);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    base.call(mat, sh, renderer);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float above;\nvarying float vAbove;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAbove = above;');
    sh.uniforms.uSand = { value: new THREE.Color('#cdbd8e') };
    sh.uniforms.uMud = { value: new THREE.Color('#77754f') };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAbove;\nuniform vec3 uSand;\nuniform vec3 uMud;')
      // each triangle's own shade carries on into its sand
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vAbove < 0.34) diffuseColor.rgb = (vAbove < -0.3 ? uMud : uSand) * (0.86 + 0.5 * vColor.g);');
  };
  // or it would share crisp's shader, which three.js tells apart by the function above
  mat.customProgramCacheKey = () => 'shoreline';
  return mat;
}

interface Flora {
  /** grass colours; lighter than the ground, or it wouldn't show */
  grass: string[];
  flowers: string[];
}

const FLORA: Record<RouteId, Flora> = {
  // daisies, buttercups and campion
  valley: { grass: ['#6fb84e', '#8ecb58', '#5aa548'], flowers: ['#ffffff', '#ffdc4a', '#f08fb8'] },
  // poppies, ox-eye daisies and hawkbit in dry downland grass
  rolling: { grass: ['#b9bd58', '#d3c670', '#9db04c'], flowers: ['#ef4a35', '#fff8e6', '#ffd23f'] },
  // heather and tormentil in bleached mountain grass
  emberwood: { grass: ['#d2b25a', '#b9a04a', '#e0c273'], flowers: ['#c77ae0', '#e3a0ea', '#ffb52e'] },
  // daisies, bellflowers and globeflowers on the lake's banks
  lake: { grass: ['#7dbb55', '#97cc62', '#62a94c'], flowers: ['#ffffff', '#7f8ff0', '#ffdc4a'] },
};

/** high on an alpine route the grass is bleached, then frosted */
const BLEACHED = new THREE.Color('#cbbd98');
const FROSTED = new THREE.Color('#e6ecf4');

/** tufts are planted in pieces this long, so those behind you or far off aren't drawn (m) */
const PIECE_M = 100;
/** too small to see beyond this (m) */
const SEEN_M = 320;
/** a piece's clumps, the tufts in each, and how many of those have a flower */
const CLUMPS = 60;
const TUFTS = 7;
const BLOOMS = 3;

/** seven blades leaning outwards; lit from above on both sides, so they match the ground they stand on */
function tuftShape() {
  const pos: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = 0.1 + (i % 3) * 0.07;
    const lean = r + 0.12 + (i % 2) * 0.1;
    const h = 0.34 + ((i * 5) % 4) * 0.09;
    const [l, m, tip] = [
      [c * r - s * 0.06, 0, s * r + c * 0.06],
      [c * r + s * 0.06, 0, s * r - c * 0.06],
      [c * lean, h, s * lean],
    ];
    pos.push(...l, ...m, ...tip, ...m, ...l, ...tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  return g;
}

/** an open flower on a stalk, looking up and a little to the side; its shades multiply the flower's own colour */
function flowerShape() {
  const shade = (geo: THREE.BufferGeometry, r: number, gr: number, b: number) => {
    const g = geo.toNonIndexed();
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    // lit from above all over, like the grass, or its shaded side would look black
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0, 1, 0]).flat(), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [r, gr, b]).flat(), 3));
    return g;
  };
  const head = [
    // the cup from below, the open face, and a darker eye
    shade(new THREE.ConeGeometry(0.1, 0.06, 6, 1, true).rotateX(Math.PI).translate(0, -0.03, 0), 0.8, 0.8, 0.8),
    shade(new THREE.ConeGeometry(0.1, 0.012, 6, 1, true).translate(0, 0.006, 0), 1, 1, 1),
    shade(new THREE.ConeGeometry(0.036, 0.03, 5, 1, true).translate(0, 0.02, 0), 0.75, 0.5, 0.12),
  ].map((g) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(0.45).setPosition(0, 0.56, 0.02)));
  return mergeGeometries([...head, shade(new THREE.CylinderGeometry(0.009, 0.012, 0.54, 3, 1, true).translate(0, 0.26, 0), 0.3, 0.42, 0.16)]);
}

export interface MeadowOpts {
  id: RouteId;
  lengthM: number;
  /** the ground's own point beside the road, `l` metres to the right at distance d; null where nothing grows */
  ground: (d: number, l: number) => THREE.Vector3 | null;
  /** on an alpine route, how far up a height is (looks.ts): the grass thins out and pales on the way to the snow */
  climbed?: (y: number) => number;
  /** what bends it, if anything */
  wind?: Wind;
}

/** Tufts of grass with flowers among them, thickest near the road and thinning out by 30 m. */
export class Meadow {
  readonly group = new THREE.Group();
  private pieces: { group: THREE.Group; x: number; z: number }[] = [];

  constructor({ id, lengthM, ground, climbed, wind }: MeadowOpts) {
    const rand = rng(77);
    const flora = FLORA[id];
    const tones = flora.grass.map((h) => new THREE.Color(h));
    const blooms = flora.flowers.map((h) => new THREE.Color(h));
    const [tuft, flower] = [tuftShape(), flowerShape()];
    const sway = (mat: THREE.Material) => small(wind?.grass(mat) ?? mat);
    const grassMat = sway(new THREE.MeshLambertMaterial());
    const flowerMat = sway(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const n = Math.floor(lengthM / PIECE_M);
    const piece = lengthM / n;
    for (let i = 0; i < n; i++) {
      const grass = new THREE.InstancedMesh(tuft, grassMat, CLUMPS * TUFTS);
      const flowers = new THREE.InstancedMesh(flower, flowerMat, CLUMPS * BLOOMS);
      let [ng, nf] = [0, 0];
      const mid = new THREE.Vector3();
      for (let k = 0; k < CLUMPS; k++) {
        const d = (i + rand()) * piece;
        const side = rand() < 0.5 ? -1 : 1;
        const l = 4.7 + rand() ** 1.7 * 26;
        // one kind of flower to a clump, and none in some
        const kind = blooms[Math.floor(rand() * blooms.length)];
        const flowery = rand() < 0.6;
        for (let j = 0; j < TUFTS; j++) {
          const p = ground(d + (rand() - 0.5) * 5, side * Math.max(4.2, l + (rand() - 0.5) * 4));
          const [turn, size, tone, dim] = [rand() * Math.PI * 2, 0.75 + rand() * 0.75, Math.floor(rand() * tones.length), 0.86 + rand() * 0.24];
          const [luck, bloomLuck] = [rand(), rand()];
          if (!p) continue;
          const high = climbed?.(p.y) ?? 0;
          if (luck > grassShare(high)) continue;
          mid.add(p);
          p.y -= 0.03;
          grass.setMatrixAt(ng, m.compose(p, q.setFromAxisAngle(up, turn), new THREE.Vector3().setScalar(size * grassHeight(high))));
          grass.setColorAt(ng++, c.copy(tones[tone]).lerp(BLEACHED, bareness(high) * 0.5).lerp(FROSTED, snowiness(high) * 0.25).multiplyScalar(dim));
          if (!flowery || j >= BLOOMS || bloomLuck > flowerShare(high)) continue;
          flowers.setMatrixAt(nf, m.scale(new THREE.Vector3().setScalar(0.95)));
          flowers.setColorAt(nf++, kind);
        }
      }
      if (!ng) continue;
      const group = new THREE.Group();
      grass.count = ng;
      flowers.count = nf;
      grass.receiveShadow = flowers.receiveShadow = true;
      group.add(grass, flowers);
      mid.divideScalar(ng);
      this.pieces.push({ group, x: mid.x, z: mid.z });
      this.group.add(group);
    }
  }

  /** draw only what's near enough to see */
  update(x: number, z: number) {
    for (const p of this.pieces) p.group.visible = (p.x - x) ** 2 + (p.z - z) ** 2 < SEEN_M ** 2;
  }
}
