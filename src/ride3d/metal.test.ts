import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { Kit } from './kit';

it('has metal shine only where a kit says so', () => {
  const coversOf = (shines: boolean) => {
    const k = new Kit();
    k.shines = shines;
    for (const of of ['metal', 'slate'] as const) k.cover(of, new THREE.BoxGeometry(), '#9aa3a8');
    return [...(k as unknown as { covered: Map<string, unknown> }).covered.keys()];
  };
  expect(coversOf(false)).toEqual(['metal', 'slate']);
  expect(coversOf(true)).toEqual(['tin', 'slate']);
});
