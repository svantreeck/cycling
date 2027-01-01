import * as THREE from 'three/webgpu';
import { Heap } from './heap';
import { pretend, thereOn } from './pretend';
import { openCard } from './card';
import { PART, type Several } from './handover';
import { forgetDrawn, gather, makeRenderer, start } from './renderer';
import { Scenery } from './scenery';
import { finish } from './steps';
import { Sun, SunShadow } from './sunShadow';

it('has the graphics card let go of the samples of each pixel once they are mixed', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas, antialias: true }) as unknown as { _getFrameBufferTarget(): THREE.RenderTarget };
    expect(renderer._getFrameBufferTarget()).toMatchObject({ samples: 4, storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false });
  }));

it('keeps how far off everything is once, and not for the canvas as well', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const scene = new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    renderer.render(scene, new THREE.PerspectiveCamera());
    const pictures = [...thereOn((await openCard()).device).values()].flatMap(({ how }) => ('format' in how ? [how.format] : []));
    expect(pictures.filter((f) => f.startsWith('depth'))).toHaveLength(1);
  }));

/** what's kept for each kind of picture the still scenery is in: see `Common` */
interface Kept {
  common?: { numbers: Set<{ buffer: Float32Array; uniforms: { nodeUniform: { name: string }; offset: number }[] }> };
  tapes: ({ version: number; settings: { groups: object[] }[] } | undefined)[];
}

/** a few things that keep still, in the sun, the first with a picture on it, and what draws them */
async function sunny(canvas: HTMLCanvasElement) {
  const renderer = makeRenderer({ canvas });
  renderer.shadowMap.enabled = true;
  await start(renderer);
  const handover = gather(renderer);
  const sun = new Sun('#fff', 2);
  sun.position.set(3, 5, 2);
  sun.castShadow = true;
  sun.shadow = new SunShadow();
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  const things = ['red', 'blue', 'green'].map((color, i) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ color, flatShading: i === 1, map: i ? null : map }));
    mesh.position.x = i;
    // the flat one is drawn first, with a shader that knows nothing of shadows
    return Object.assign(mesh, { castShadow: true, receiveShadow: i !== 1 });
  });
  const scene = new THREE.Scene().add(sun, ...things);
  const scenery = new Scenery();
  scenery.heap = new Heap(handover.card);
  finish(scenery.take(scene, [], { first: false, mirrored: false }));
  const camera = new THREE.PerspectiveCamera();
  scene.onBeforeRender = (_r, _s, c) => scenery.seenBy(c, c === camera ? 'view' : 'mid');
  const draw = (x: number) => {
    camera.position.set(x, 0, 9);
    camera.updateMatrixWorld();
    scenery.update(camera.position, { view: { least: 0.001, lit: 0.001 }, mid: 0.01, wide: 0.01 });
    renderer.updateFrame();
    handover.begin();
    renderer.render(scene, camera);
    handover.end();
  };
  const kinds = () => [...(scenery.group as unknown as { kinds: Map<object, Kept> }).kinds.values()];
  return { renderer, scenery, camera, map, draw, kinds, taped: () => kinds().flatMap((k) => k.tapes.flatMap((t) => (t ? [t.settings[0]] : []))) };
}

it('leaves the page alone between pictures', () =>
  pretend(async (canvas) => {
    const asks = vi.spyOn(globalThis, 'requestAnimationFrame');
    const { draw } = await sunny(canvas);
    draw(0);
    expect(asks).not.toHaveBeenCalled();
    asks.mockRestore();
  }));

it('can forget the last thing it drew, which three.js would keep, and all of its world', () =>
  pretend(async (canvas) => {
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const mat = new THREE.MeshPhongMaterial();
    const scene = new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
    const camera = new THREE.PerspectiveCamera();
    camera.position.z = 5;
    const { getCache } = THREE.MaterialNode.prototype as unknown as { getCache(property: string, type: string): { reference: object | null } };
    const last = () => getCache('shininess', 'float').reference;
    for (const shininess of [10, 20]) {
      mat.shininess = shininess;
      renderer.updateFrame();
      renderer.render(scene, camera);
      expect(last()).toBe(mat);
      forgetDrawn();
      expect(last()).toBeNull();
    }
  }));

it('tells the still scenery where the camera is, though the shadows are drawn once its picture has begun', () =>
  pretend(async (canvas) => {
    const { draw, camera, kinds } = await sunny(canvas);
    for (const x of [0, 1, 2]) draw(x);
    // for each kind of picture, all that shaders are told of where it's seen from
    const views = kinds().map(({ common }) => [...common!.numbers].map(({ buffer, uniforms }) => {
      const { offset } = uniforms.find((u) => u.nodeUniform.name === 'cameraViewMatrix')!;
      return [...buffer.subarray(offset, offset + 16)];
    }));
    expect(views).toHaveLength(2);
    const own = [...new Float32Array(camera.matrixWorldInverse.elements)];
    expect(views.filter((all) => all.length && all.every((v) => v.join() === own.join()))).toHaveLength(1);
    expect(views.filter((all) => all.some((v) => v.join() === own.join()))).toHaveLength(1);
  }));

it('is shown one of each kind of thing in the scenery once, and all of them anew when that has changed', () =>
  pretend(async (canvas) => {
    const { draw, scenery, taped } = await sunny(canvas);
    draw(0);
    const was = taped();
    // three colors as you see them, and what all of them are for the sun
    expect(was).toHaveLength(4);
    draw(1);
    expect(taped().map((x, i) => x === was[i])).toEqual([true, true, true, true]);
    scenery.again();
    draw(2);
    expect(taped().map((x, i) => x === was[i])).toEqual([false, false, false, false]);
  }));

it('is shown what has a picture on it again once that was let go of, or it would be drawn with one that is gone', () =>
  pretend(async (canvas) => {
    const { draw, map, taped } = await sunny(canvas);
    draw(0);
    const was = taped();
    map.dispose();
    map.needsUpdate = true;
    draw(1);
    const now = taped();
    // not what the sun sees of it: that has no picture
    expect(now.filter((x, i) => x !== was[i])).toHaveLength(1);
    draw(2);
    expect(taped()).toEqual(now);
  }));

it('mentions a picture that was let go of nowhere any more, or the graphics card would keep it', () =>
  pretend(async (canvas) => {
    const { device } = await openCard();
    // each is another
    device.createBindGroup = () => ({}) as GPUBindGroup;
    const { renderer, draw, map, kinds } = await sunny(canvas);
    const { backend, _textures: textures } = renderer as unknown as { backend: { get(o: object): { group?: object } }; _textures: { get(t: object): { bindGroups: Set<object> } } };
    draw(0);
    const mentions = [...textures.get(map).bindGroups];
    const had = mentions.map((g) => backend.get(g).group);
    const kept = () => [...mentions.map((g) => backend.get(g).group), ...kinds().flatMap((k) => k.tapes.flatMap((t) => t?.settings.flatMap((s) => s.groups) ?? []))].filter((g) => g && had.includes(g));
    // by three.js, and on the tape
    expect(kept()).toHaveLength(2);
    map.dispose();
    expect(kept()).toEqual([]);
  }));

it('keeps nothing of what it made the smaller sizes of a picture with', () =>
  pretend(async (canvas) => {
    const { device } = await openCard();
    const made = vi.spyOn(device, 'createRenderBundleEncoder');
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const map = Object.assign(new THREE.DataTexture(new Uint8Array(4 * 8 * 8), 8, 8), { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const scene = new THREE.Scene().add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map })));
    const camera = new THREE.PerspectiveCamera();
    camera.position.z = 5;
    const { backend } = renderer as unknown as { backend: { get(t: object): { texture: object }; textureUtils: { _getPassUtils(): { get(t: object): object } } } };
    // 4, 2 and 1: also when there's another picture on it
    for (const times of [3, 6]) {
      map.needsUpdate = true;
      renderer.updateFrame();
      renderer.render(scene, camera);
      expect(made).toHaveBeenCalledTimes(times);
      expect(backend.textureUtils._getPassUtils().get(backend.get(map).texture)).toEqual({});
    }
    made.mockRestore();
  }));

it('draws only the parts of a thing that has some, one after another, and what comes next as a whole', () =>
  pretend(async (canvas) => {
    const { device } = await openCard();
    const drawn: number[][] = [];
    let set = 0;
    const pass = new Proxy({}, { get: (_, call) => (...a: number[]) => void (call === 'drawIndexed' ? drawn.push(a) : call === 'setPipeline' && set++) });
    device.createCommandEncoder = () => ({ beginRenderPass: () => pass, copyBufferToBuffer: () => {}, finish: () => ({}) }) as unknown as GPUCommandEncoder;
    const renderer = makeRenderer({ canvas });
    await start(renderer);
    const handover = gather(renderer);
    const several: Several = { n: 2, numbers: new Uint32Array([6, 3, 0, 0, 0, 12, 1, 24, 8, 40, 9, 9, 9, 9, 9]) };
    const [parts, whole] = [0, 1].map((i) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), { renderOrder: i, frustumCulled: false }));
    parts.userData.several = several;
    const scene = new THREE.Scene().add(parts, whole);
    renderer.setRenderTarget(new THREE.RenderTarget(4, 4));
    const frame = () => {
      drawn.length = set = 0;
      handover.begin();
      renderer.render(scene, new THREE.PerspectiveCamera());
      handover.end();
      return [...drawn];
    };
    const all = [36, 1, 0, 0, 0];
    expect(frame()).toEqual([[6, 3, 0, 0, 0], [12, 1, 24, 8, 40], all]);
    expect(set).toBeLessThanOrEqual(2);
    several.n = 1;
    expect(frame()).toEqual([[6, 3, 0, 0, 0], all]);
    several.numbers.copyWithin(0, 2 * PART);
    expect(frame()).toEqual([[9, 9, 9, 9, 9], all]);
  }));
