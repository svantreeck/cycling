import * as THREE from 'three/webgpu';
import { openCard } from './card';
import { drawnOn, pretend } from './pretend';
import { makeRenderer, start } from './renderer';

it('counts what it is told to draw, with a list of corners or without, and as often as it is there', () =>
  pretend(async () => {
    const { device } = await openCard();
    const into = device.createTexture({ size: [64, 32], format: 'rgba8unorm', usage: 16 });
    const to = device.createCommandEncoder();
    const colors = to.beginRenderPass({ colorAttachments: [{ view: into.createView(), loadOp: 'clear', storeOp: 'store' }] });
    colors.draw(6);
    colors.drawIndexed(36, 4);
    colors.draw(3, 0);
    to.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: into.createView() } }).draw(3, 5);
    const drawn = drawnOn(device);
    expect(drawn).toMatchObject([{ depth: false, draws: 3, triangles: 2 + 12 * 4 }, { depth: true, draws: 1, triangles: 5 }]);
    expect(drawn[0].on === into).toBe(true);
    expect(drawn[1].on).toBeUndefined();
    expect(drawnOn(device)).toEqual([]);
  }));

it('counts what three.js draws', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const mat = new THREE.MeshBasicMaterial();
    // these have a list, and the single one hasn't
    const many = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 7);
    const scene = new THREE.Scene().add(many, new THREE.Mesh(new THREE.BoxGeometry().toNonIndexed(), mat));
    const { device } = await openCard();
    drawnOn(device);
    renderer.render(scene, new THREE.PerspectiveCamera());
    const [view, page] = drawnOn(device);
    expect([view.depth, view.draws, view.triangles]).toEqual([true, 2, 12 * 8]);
    // which is then put there with one that covers all of it
    expect(page).toEqual({ on: 'page', depth: false, draws: 1, triangles: 1 });
  }));
