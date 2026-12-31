import * as THREE from 'three/webgpu';
import { Effects } from './effects';
import { finish } from './steps';

/** the last steps of a frame: how wide what's drawn into is, and whether that comes out opaque */
function steps(how: { share: number; smooth: boolean }) {
  let to: THREE.RenderTarget | null = null;
  const drawn: [number | 'page', number][] = [];
  const renderer = {
    getRenderTarget: () => to,
    setRenderTarget: (t: THREE.RenderTarget | null) => void (to = t),
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(1000, 600),
    getPixelRatio: () => 2,
    render: () => void drawn.push([to ? to.width : 'page', opaque.value]),
  } as unknown as THREE.WebGPURenderer;
  const effects = Object.assign(new Effects(renderer, { exposure: 1, glow: 1, shade: 1 }, 0), how);
  const { opaque } = effects as unknown as { opaque: { value: number } };
  finish(effects.draw(new THREE.Scene(), new THREE.PerspectiveCamera(), 1 / 60, new THREE.Vector3()));
  // those of the glow are smaller
  return drawn.slice(-3).filter(([wide]) => wide === 'page' || wide > 700);
}

it('draws the finished picture on the page, opaque', () => {
  expect(steps({ share: 1, smooth: false })).toEqual([['page', 1]]);
});

it('tells the steps that smooth its edges and make it bigger how light each pixel is, instead', () => {
  expect(steps({ share: 1, smooth: true })).toEqual([[1000, 0], ['page', 1]]);
  expect(steps({ share: 0.77, smooth: false })).toEqual([[770, 0], ['page', 0]]);
  expect(steps({ share: 0.77, smooth: true })).toEqual([[770, 0], [770, 0], ['page', 0]]);
});
