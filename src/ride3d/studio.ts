/**
 * Where the small 3D pictures for the menus and popups are taken, on a clear background. One renderer draws them all: each
 * would hold on to the graphics card by itself otherwise, and the title gallery alone has thirteen.
 *
 * A picture that moves is drawn straight onto its own canvas, if the card can do that (card.ts). One that keeps still is
 * drawn on the studio's, and copied: a canvas that the graphics card draws on takes several times the memory. But for a copy
 * the whole page has to wait until the card is done, which is a lot for thirty pictures a second.
 */
import * as THREE from 'three/webgpu';
import { openCard, type Card } from './card';
import { goesFirst } from './quiet';
import { giveBack, makeRenderer, start, unhurried } from './renderer';
import { disposeTree, letGo } from './riderParts';

/** the largest still picture there is (pixels). It can grow, but resizing is slow */
const STILL = { width: 300, height: 206 };
/** nobody has wanted a picture for this long (ms): on to the next page takes less */
const CLOSE_AFTER_MS = 2000;
/** and there are some, but none has been taken for this long (ms) */
const REST_AFTER_MS = 1000;

export interface Shot {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

/** a picture that's still to be taken */
interface Wanted {
  /** it waits for the graphics card, which is working something out for it */
  held?: boolean;
  done: Promise<void>;
  finish: () => void;
  fail: (e: unknown) => void;
}

class Studio {
  private opened?: Promise<void>;
  /** these are there once it's open */
  private card!: Card;
  private renderer?: THREE.WebGPURenderer;
  private draw!: ReturnType<typeof unhurried>;
  /** the canvas for those that are copied */
  private still!: THREE.CanvasTarget;
  private wanted = new Map<Picture, Wanted>();
  private busy = false;
  private resting = 0;
  /** all that's been in a picture */
  private seen = new Set<THREE.Scene>();

  /** Have a picture taken when it's its turn. Resolves once it's there, and throws if there's no 3D after all, or no longer. */
  async take(picture: Picture) {
    const was = this.wanted.get(picture);
    if (was) return was.done;
    let finish = () => {};
    let fail: (e: unknown) => void = () => {};
    const done = new Promise<void>((yes, no) => ([finish, fail] = [yes, no]));
    this.wanted.set(picture, { done, finish, fail });
    await (this.opened ??= this.open().catch((e) => {
      this.shut();
      throw e;
    }));
    void this.work();
    return done;
  }

  private async open() {
    this.card = await openCard();
    const renderer = (this.renderer = makeRenderer({ canvas: this.card.canvas(), alpha: true, antialias: true }));
    this.still = renderer.getCanvasTarget();
    renderer.onDeviceLost = () => this.shut();
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(STILL.width, STILL.height, false);
    await start(renderer, false);
    this.draw = unhurried(renderer, this.card.known);
  }

  /** The next picture is taken in a new one. */
  private shut() {
    if (studio === this) studio = undefined;
  }

  /** Is it drawn straight onto its canvas? */
  private direct = ({ own, canvas }: Picture) => !!own && this.card.fits(canvas);

  /** Is there one that's still to come, and isn't waiting for the graphics card? */
  get pressing() {
    return [...this.wanted].some(([p, w]) => !p.there && !w.held);
  }

  forget(picture: Picture) {
    this.wanted.get(picture)?.finish();
    this.wanted.delete(picture);
  }

  /** Give back all it has on the graphics card. */
  async close() {
    // not while it's still getting hold of that
    await this.opened?.catch(() => {});
    clearTimeout(this.resting);
    for (const scene of this.seen) disposeTree(scene);
    letGo(this.renderer);
  }

  /** At each refresh of the screen one that keeps still, as some browsers copy only the first that's drawn in one, and all that move. */
  private async work() {
    if (this.busy) return;
    this.busy = true;
    clearTimeout(this.resting);
    const renderer = this.renderer!;
    for (;;) {
      await new Promise(requestAnimationFrame);
      const next = [...this.wanted].filter(([, w]) => !w.held);
      if (!next.length) break;
      renderer.updateFrame();
      const copied = next.find(([p]) => !this.direct(p));
      for (const one of next) if (one === copied || this.direct(one[0])) this.takeNow(...one);
    }
    this.busy = false;
    this.resting = setTimeout(() => giveBack(renderer), REST_AFTER_MS);
  }

  private takeNow(picture: Picture, wanted: Wanted) {
    try {
      const missing = this.shoot(picture);
      if (missing.length) {
        wanted.held = true;
        void Promise.all(missing).then(() => {
          wanted.held = false;
          void this.work();
        });
        return;
      }
      picture.there = true;
      wanted.finish();
    } catch (e) {
      // the graphics card is gone, or has no room: the ones after it may still work out
      wanted.fail(e);
    }
    this.wanted.delete(picture);
  }

  /** Draw it. If the graphics card is still working on something in it, that's returned, and the canvas stays as it is. */
  private shoot(picture: Picture) {
    const renderer = this.renderer!;
    const { canvas, own, pose } = picture;
    const { width, height } = canvas;
    const copy = this.direct(picture) ? undefined : canvas.getContext('2d');
    if (copy === null) throw new Error('That canvas was drawn on with another graphics card');
    renderer.setCanvasTarget(copy ? this.still : own!);
    const { x, y } = renderer.getSize(new THREE.Vector2());
    if (copy) {
      if (width > x || height > y) renderer.setSize(Math.max(width, x), Math.max(height, y), false);
      renderer.setViewport(0, 0, width, height);
    } else if (width !== x || height !== y) {
      // the page has made it another size, say because the device was turned. three.js doesn't notice by itself, and the graphics card would refuse every picture
      renderer.setSize(width, height, false);
    }
    const { scene, camera } = pose();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    this.seen.add(scene);
    const missing = this.draw(scene, camera);
    if (copy && !missing.length) {
      copy.clearRect(0, 0, width, height);
      copy.drawImage(renderer.domElement, 0, 0, width, height, 0, 0, width, height);
    }
    return missing;
  }
}

let studio: Studio | undefined;
goesFirst(() => !!studio?.pressing);
/** how many pictures there are on the page */
let pictures = 0;
let closing = 0;
/** canvases that are drawn on directly, and how many pictures want each: a rider who changes clothes is a new one */
const direct = new Map<HTMLCanvasElement, { target: THREE.CanvasTarget; wantedBy: number }>();

/** One canvas on the page. `pose` is asked for what to show each time it's drawn, when it's its turn: that's soon enough to put it together. */
export class Picture {
  /** it has been taken at least once */
  there = false;
  /** its canvas, to be drawn on directly: only one that moves has that */
  readonly own?: THREE.CanvasTarget;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly pose: () => Shot,
    moves = false,
  ) {
    pictures++;
    clearTimeout(closing);
    if (moves) {
      let on = direct.get(canvas);
      if (!on) direct.set(canvas, (on = { target: new THREE.CanvasTarget(canvas), wantedBy: 0 }));
      on.wantedBy++;
      this.own = on.target;
    }
  }

  /** Resolves once it's there; throws if there's no 3D after all. */
  draw() {
    return (studio ??= new Studio()).take(this);
  }

  dispose() {
    studio?.forget(this);
    const { canvas } = this;
    const on = this.own && direct.get(canvas);
    if (on) {
      on.wantedBy--;
      // what's on it stays until another picture takes its place, which would come right away
      setTimeout(() => {
        if (on.wantedBy || !direct.delete(canvas)) return;
        letGo(on.target);
        canvas.getContext('webgpu')?.unconfigure();
      });
    }
    if (--pictures) return;
    // it holds a few MB, which a ride has better use for
    closing = setTimeout(() => {
      void studio?.close();
      studio = undefined;
    }, CLOSE_AFTER_MS);
  }
}
