import * as THREE from 'three';
import { Crowd, shapeOf } from './crowd';
import { TALL_M, Weebles } from './weeble';

const size = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
/** only what takes a person's shirt, skin, hair or hat color */
function part(detail: 'near' | 'far', which: number) {
  const g = shapeOf(detail);
  const takes = g.getAttribute('takes');
  const from = Array.from({ length: takes.count }, (_, i) => i).filter((i) => takes.getX(i) === which);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute((g.getAttribute('position').array as Float32Array).slice(from[0] * 3, (from[from.length - 1] + 1) * 3), 3));
}

describe.each(['near', 'far'] as const)('a person seen from %s', (detail) => {
  it('is one egg: every part stands on the ground, no bigger than the rider', () => {
    const { min, max } = size(shapeOf(detail));
    expect(min.y).toBeGreaterThanOrEqual(0);
    expect(max.y * TALL_M).toBeLessThan(1.6);
    expect((max.x - min.x) * TALL_M).toBeLessThan(0.9);
  });

  it('is cheap enough to have hundreds of', () => {
    expect(shapeOf(detail).getAttribute('position').count / 3).toBeLessThan(detail === 'near' ? 900 : 260);
  });

  it('keeps its head under its hair, and its hair under its hat', () => {
    const [head, hair, hat] = [1, 2, 3].map((w) => part(detail, w));
    const ray = new THREE.Raycaster();
    /** how far from the middle of the head a part reaches, looking up at `up` and round at `round` */
    const reach = (g: THREE.BufferGeometry, up: number, round: number) => {
      ray.set(new THREE.Vector3(0, 0.8, 0), new THREE.Vector3(Math.cos(up) * Math.sin(round), Math.sin(up), Math.cos(up) * Math.cos(round)));
      const hits = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
      return Math.max(0, ...hits.map((h) => h.distance));
    };
    // above the hairline and the brim, all the way round
    for (let round = 0; round < 6.2; round += 0.3)
      for (const up of [0.75, 1, 1.25, 1.5]) {
        expect(reach(hair, up, round)).toBeGreaterThan(reach(head, up, round));
        expect(reach(hat, up, round)).toBeGreaterThan(reach(hair, up, round));
      }
  });
});

describe('drawing them all', () => {
  /** seen from the middle, looking along -z; one near, two far off (one a priest), one behind and one long way behind */
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  const other = new THREE.PerspectiveCamera();
  const w = new Weebles(Array<string>(5).fill('#f00'), 1, [undefined, 'priest']);
  [-5, -300, -200, 5, 500].forEach((z, i) => w.place(i, 0, -1, z, { ry: 0, tall: 1 }));
  const scene = new THREE.Group();
  scene.add(w.group);
  const crowd = new Crowd(camera);
  crowd.take(scene);
  crowd.build(true);
  crowd.update(0.001);
  const [near, far, priests] = crowd.group.children as THREE.InstancedMesh[];
  const drawn = (m: THREE.InstancedMesh, by: THREE.Camera) => (m.onBeforeRender(null as never, null as never, by, null as never, null as never, null as never), m.count);
  const m = new THREE.Matrix4();
  const at = (mesh: THREE.InstancedMesh, i: number) => (mesh.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m).z);

  it('gives a face only to those near and in view', () => {
    expect(drawn(near, camera)).toBe(1);
    expect(at(near, 0)).toBe(-5);
    expect(drawn(far, camera)).toBe(2);
    expect([at(far, 0), at(far, 1)]).toEqual([-300, -200]);
  });

  it('has shadows and reflections of them all in the simpler shape, but for those far behind', () => {
    expect(drawn(near, other)).toBe(0);
    expect(drawn(far, other)).toBe(4);
    far.onBeforeShadow(null as never, null as never, camera, other, null as never, null as never, null as never);
    expect(far.count).toBe(4);
  });

  it('draws each kind of outfit once, on those who wear it', () => {
    expect(crowd.group.children).toHaveLength(3);
    expect(drawn(priests, camera)).toBe(1);
    expect(at(priests, 0)).toBe(-300);
  });

  it('leaves out who has gone, and groups out of sight', () => {
    w.leave(0);
    crowd.update(0.001);
    expect(near.visible).toBe(false);
    scene.visible = false;
    crowd.update(0.001);
    expect(far.visible).toBe(false);
    scene.visible = true;
  });

  it('has a place in the shaders of three.js for what each person looks like', () => {
    for (const [mat, lib] of [[far.material, THREE.ShaderLib.lambert], [far.customDepthMaterial!, THREE.ShaderLib.depth]] as [THREE.Material, { vertexShader: string; fragmentShader: string }][]) {
      const sh = { uniforms: {}, ...lib } as THREE.WebGLProgramParametersWithUniforms;
      mat.onBeforeCompile(sh, null as never);
      expect(sh.vertexShader).toMatch(/attribute vec3 person_hat[^]*transformed = vec3\( 0\.0 \)/);
      if (lib === THREE.ShaderLib.lambert) expect(sh.vertexShader).toMatch(/vColor\.rgb \*= takes/);
    }
  });
});
