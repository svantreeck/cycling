import type * as THREE from 'three/webgpu';
import { makeRenderer } from './renderer';
import { pretend } from './written';

it('has the graphics card let go of the samples of each pixel once they are mixed', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas, antialias: true }) as unknown as { _getFrameBufferTarget(): THREE.RenderTarget };
    expect(renderer._getFrameBufferTarget()).toMatchObject({ samples: 4, storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false });
  }));
