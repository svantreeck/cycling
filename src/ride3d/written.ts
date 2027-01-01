/** For tests: a graphics card that keeps what it's given, and the shaders three.js writes for a material with our changes. */
import * as THREE from 'three/webgpu';
import { Out, writeCorners, writeTriangles } from './packed';
import { FLAGS, pretend } from './pretend';
import { makeRenderer, start } from './renderer';
import { measure } from './slim';
import { unreadList, unreadShape } from './unread';

/** A graphics card for the lists of the still scenery (heap.ts), that only keeps what it's given: what's in a buffer is in its `bytes`. */
export function listCard() {
  Object.assign(globalThis, FLAGS);
  const made: { label: string; size: number; bytes: Uint8Array; gone: boolean }[] = [];
  const card = {
    device: {
      createBuffer: ({ label = '', size }: GPUBufferDescriptor) => {
        const b = { label, size, bytes: new Uint8Array(size), gone: false, destroy: () => void (b.gone = true) };
        made.push(b);
        return b as unknown as GPUBuffer;
      },
      createBindGroup: (how: GPUBindGroupDescriptor) => ({ ...how }) as unknown as GPUBindGroup,
    },
    write(to: GPUBuffer, at: number, data: ArrayBufferView, from = 0, size?: number) {
      const each = (data as Uint32Array).BYTES_PER_ELEMENT;
      const n = (size ?? data.byteLength / each - from) * each;
      // as strict as the real one
      if (at % 4 || n % 4) throw new Error('it only takes whole words');
      (to as unknown as { bytes: Uint8Array }).bytes.set(new Uint8Array(data.buffer, data.byteOffset + from * each, n), at);
    },
  };
  return { card, made };
}

/** The same shape as it comes from the ready-made world (unread.ts): packed. */
export function packedShape(g: THREE.BufferGeometry) {
  const corners = new Out();
  const { layout, n, of } = writeCorners(corners, g);
  const index = of ?? g.index?.array ?? Uint32Array.from({ length: n }, (_, i) => i);
  const triangles = new Out();
  writeTriangles(triangles, index);
  const { boundingBox, boundingSphere } = measure(g);
  return unreadShape(layout, n, unreadList(n > 1 << 16, index.length, triangles.bytes), boundingBox!, boundingSphere!.radius, corners.bytes);
}

let renderer: THREE.WebGPURenderer | undefined;

/** what a shape says about each of its corners, and in how many numbers */
type Says = Record<string, number>;

/** `says`: what the shape has besides places and which way they face. `light` shines on it, `shaded` has shadows fall on it, `many` makes it one of many copies, and it stands in a `haze`. */
export async function written(mat: THREE.Material, { says = {}, light, shaded = false, many = false, haze }: { says?: Says; light?: THREE.Light; shaded?: boolean; many?: boolean; haze?: object } = {}) {
  const g = new THREE.BufferGeometry();
  for (const [name, n] of Object.entries({ position: 3, normal: 3, uv: 2, ...says })) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * n), n));
  const mesh = many ? new THREE.InstancedMesh(g, mat, 2) : new THREE.Mesh(g, mat);
  mesh.receiveShadow = shaded;
  const scene = new THREE.Scene().add(mesh, light ?? new THREE.HemisphereLight());
  if (haze) (scene as unknown as { fogNode: object }).fogNode = haze;
  return pretend(async (canvas) => {
    if (!renderer) {
      renderer = makeRenderer({ canvas });
      renderer.shadowMap.enabled = true;
      await start(renderer);
    }
    const { vertexShader, fragmentShader } = await renderer.debug.getShaderAsync(scene, new THREE.PerspectiveCamera(), mesh);
    return { vertex: vertexShader!, fragment: fragmentShader! };
  });
}
