import * as THREE from 'three/webgpu';
import { Effects } from './effects';

/** where each step of a frame is drawn, by its size, and whether what comes last is opaque */
function steps(how: { share: number; smooth: boolean }) {
  let to: THREE.RenderTarget | null = null;
  const drawn: (number | 'page')[] = [];
  const renderer = {
    getRenderTarget: () => to,
    setRenderTarget: (t: THREE.RenderTarget | null) => void (to = t),
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(1000, 600),
    getPixelRatio: () => 2,
    render: () => void drawn.push(to ? to.width : 'page'),
  } as unknown as THREE.WebGPURenderer;
  const effects = Object.assign(new Effects(renderer, { exposure: 1, glow: 1, shade: 1 }, 0), how);
  effects.draw(new THREE.Scene(), new THREE.PerspectiveCamera(), 1 / 60, new THREE.Vector3());
  return { last: drawn.slice(-3), opaque: (effects as unknown as { opaque: { value: number } }).opaque.value };
}

it('draws the last step on the page, opaque', () => {
  expect(steps({ share: 1, smooth: false })).toMatchObject({ last: [expect.any(Number), expect.any(Number), 'page'], opaque: 1 });
  expect(steps({ share: 1, smooth: true })).toMatchObject({ last: [expect.any(Number), 1000, 'page'], opaque: 1 });
});

it('makes a smaller scene bigger in one step, which is told how light each pixel is instead', () => {
  expect(steps({ share: 0.77, smooth: true })).toEqual({ last: [770, 770, 'page'], opaque: 0 });
});
