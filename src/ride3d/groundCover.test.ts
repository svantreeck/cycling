import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { withRock } from './cliffs';
import { clouds, groundCover, level, type GroundKind } from './groundCover';
import { rng } from './kit';
import { LOOK } from './looks';
import { SNOW } from './snowCap';
import { mountainside } from './snowline';
import { written } from './written';

describe('the ground picture', () => {
  it('repeats without a seam', () => {
    const px = 64;
    const k = clouds(rng(3), px, [[4, 0.6], [8, 0.4]]);
    const step = (a: number, b: number) => Math.abs(k[a] - k[b]);
    let [within, across] = [0, 0];
    for (let i = 0; i < px; i++) {
      for (let j = 0; j + 1 < px; j++) within = Math.max(within, step(i * px + j, i * px + j + 1), step(j * px + i, (j + 1) * px + i));
      across = Math.max(across, step(i * px + px - 1, i * px), step((px - 1) * px + i, i));
    }
    expect(across).toBeLessThanOrEqual(within * 1.1);
  });

  it('is neither lighter nor darker than what it lies on', () => {
    const k = level(Float32Array.from({ length: 1000 }, (_, i) => 0.7 + 0.2 * Math.sin(i)));
    expect(k.reduce((a, b) => a + b, 0) / k.length / 255).toBeCloseTo(0.5, 2);
  });
});

describe('groundCover', () => {
  it('asks the ground what else it says about itself, with a shader for each kind', async () => {
    const kinds: GroundKind[] = [{ of: 'land' }, { of: 'verge', wide: 10 }, { of: 'own' }, { of: 'own', lakeY: 3 }];
    const keys = await Promise.all(
      kinds.map(async (kind) => {
        const mat = withRock(groundCover(new THREE.MeshLambertMaterial(), LOOK.valley.day, 0, kind));
        const { vertex } = await written(mat, { says: { verge: 4, own: 4, facing: 4 } });
        const says = ['verge : vec4', 'own : vec4', 'facing : vec4'].filter((x) => vertex.includes(x));
        expect(says).toEqual({ land: ['facing : vec4'], verge: ['verge : vec4', 'facing : vec4'], own: ['own : vec4', 'facing : vec4'] }[kind.of]);
        return mat.customProgramCacheKey();
      }),
    );
    expect(new Set(keys).size).toBe(kinds.length);
  });

  it('has sand only where there is a beach, wet by the height of its lake', async () => {
    const drawn = async (lakeY?: number) => (await written(groundCover(new THREE.MeshLambertMaterial(), LOOK.lake.day, 0, { of: 'own', lakeY }), { says: { own: 4, facing: 4 } })).fragment;
    expect(await drawn(123.5)).toContain('123.5');
    expect(await drawn()).not.toContain('123.5');
  });

  it('lies under the snow, not over it, and reads its picture once', async () => {
    const { fragment } = await written(groundCover(mountainside(new THREE.MeshLambertMaterial(), 0, 100), LOOK.emberwood.day, 0));
    const at = (color: string) => fragment.indexOf(new THREE.Color(color).r.toString().slice(0, 9));
    expect(at(LOOK.emberwood.day.grass)).toBeGreaterThan(-1);
    expect(at(SNOW)).toBeGreaterThan(at(LOOK.emberwood.day.grass));
    expect(fragment.match(/texture_2d<f32>/g)).toHaveLength(1);
  });

  it('has the light fall on what stands out in the rock, once that is known', async () => {
    const banks = (rock: boolean) => {
      const mat = groundCover(new THREE.MeshLambertMaterial({ flatShading: true }), LOOK.lake.day, 0, { of: 'own' });
      return written(rock ? withRock(mat) : mat, { says: { own: 4, facing: 4 } });
    };
    const lit = (await banks(true)).fragment;
    expect(lit).toMatch(/dpdx\( rockHigh \)/);
    expect(lit.indexOf('rockHigh =')).toBeLessThan(lit.indexOf('dpdx( rockHigh )'));
    expect((await banks(false)).fragment).not.toMatch(/dpdx\( rockHigh \)/);
  });
});
