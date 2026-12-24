import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clouds, groundCover, level, type GroundKind } from './groundCover';
import { rng } from './kit';
import { LOOK } from './looks';
import { mountainside } from './snowline';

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
  // the picture is drawn on a canvas, which there's none of here
  const draws = (mat: THREE.Material) => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.lambert;
    const sh = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
    const g = globalThis as { document?: unknown };
    const pen = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
    g.document = { createElement: () => ({ getContext: () => pen }) };
    try {
      mat.onBeforeCompile(sh as never, null as never);
    } finally {
      delete g.document;
    }
    return sh;
  };

  it("still finds what it replaces in three.js's shader, for every kind of ground", () => {
    const kinds: GroundKind[] = [{ of: 'land' }, { of: 'verge', wide: 10 }, { of: 'own' }, { of: 'own', lakeY: 3 }];
    const keys = kinds.map((kind) => {
      const mat = groundCover(new THREE.MeshLambertMaterial(), LOOK.valley.day, 0, kind);
      const sh = draws(mat);
      expect(sh.vertexShader).toContain('vSpot =');
      expect(sh.fragmentShader).toContain('diffuseColor.rgb = land;');
      if (kind.of !== 'land') expect(sh.vertexShader).toContain(`attribute float ${kind.of};`);
      return mat.customProgramCacheKey();
    });
    expect(new Set(keys).size).toBe(kinds.length);
  });

  it('has sand only where there is a beach, wet by the height of its lake', () => {
    const [inland, beach] = [undefined, 3].map((lakeY) => draws(groundCover(new THREE.MeshLambertMaterial(), LOOK.lake.day, 0, { of: 'own', lakeY })));
    expect(beach.fragmentShader).toMatch(/uniform float uLakeY;[^]*vSpot\.y - uLakeY/);
    expect(beach.uniforms.uLakeY.value).toBe(3);
    expect(inland.fragmentShader).not.toContain('uLakeY');
  });

  it('lies under the snow, not over it', () => {
    const { fragmentShader } = draws(groundCover(mountainside(new THREE.MeshLambertMaterial(), 0, 100), LOOK.emberwood.day, 0));
    expect(fragmentShader.indexOf('diffuseColor.rgb = land;')).toBeLessThan(fragmentShader.indexOf('snow, lies'));
    // both of them read the picture, and it can only be declared once
    expect(fragmentShader.split('#ifndef GROUND_COVER').length).toBe(3);
  });
});
