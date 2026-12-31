/** A canvas on the page that something of the 3D world is drawn on, over a clear background. */
import * as THREE from 'three/webgpu';
import { makeRenderer, start } from './renderer';
import { letGo } from './riderParts';

export interface Shot {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

/** `pose` is asked for what to show when it's time to draw it. */
export class Picture {
  private renderer: THREE.WebGPURenderer;
  private started?: Promise<void>;
  private gone = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private pose: () => Shot,
  ) {
    this.renderer = makeRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
  }

  /** Resolves once it's there; throws if there's no 3D after all. */
  async draw() {
    const { renderer, canvas } = this;
    await (this.started ??= start(renderer, false));
    if (this.gone) return;
    renderer.setSize(canvas.width, canvas.height, false);
    const { scene, camera } = this.pose();
    camera.aspect = canvas.width / canvas.height;
    camera.updateProjectionMatrix();
    // the page goes on while the graphics card works out how
    await renderer.compileAsync(scene, camera);
    if (!this.gone) renderer.render(scene, camera);
  }

  dispose() {
    this.gone = true;
    void this.started?.catch(() => {}).then(() => letGo(this.renderer));
  }
}
