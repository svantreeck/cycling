/**
 * The 3D rider as a small picture on a clear background, for the menus and popups.
 *
 * One renderer draws every portrait and each is copied onto its own plain canvas, or each would hold on to the graphics
 * card by itself, and the title gallery alone has seven.
 */
import * as THREE from 'three/webgpu';
import type { Look, Slot } from '../game/look';
import type { Mood } from '../components/FlatAvatar';
import { RAISE_M } from './bikeGeometry';
import { RiderModel } from './rider';
import { disposeTree, letGo } from './riderParts';
import { makeRenderer, start } from './renderer';
import { workshop } from './workshop';

/** how far the head hangs, by how fresh the rider is (radians) */
const NOD: Record<Mood, number> = { fresh: -0.08, neutral: 0, tired: 0.24, exhausted: 0.42 };
/** half the height of what's in view (m), and how much more it takes to fit wings in */
const HALF_VIEW_M = 0.89;
const WINGSPAN = 1.15;
const LOOK_AT = new THREE.Vector3(0, 0.81 + RAISE_M, 0.02);
/** from the rider's right and a little ahead, where the chain and the kit both show */
const FROM = new THREE.Vector3(-1, 0.2, 0.42).normalize();
const DISTANCE_M = 7;
/** nobody has wanted a picture for this long (ms): on to the next page takes less */
const CLOSE_AFTER_MS = 2000;
/** where the pedals stand in a still picture: one foot forward, one back */
const STILL_CRANK = Math.PI * 0.42;

/** the trail streams as if they were riding, however slowly the wheels turn (m/s) */
const RUSH_MPS = 4;

class Studio {
  readonly renderer = makeRenderer({ alpha: true, antialias: true });
  private started?: Promise<void>;
  /** what's still to be drawn, by the canvas it's for */
  private waiting = new Map<HTMLCanvasElement, { shoot: () => void; done: Promise<void>; finish: () => void; fail: (e: unknown) => void }>();
  private busy = false;
  readonly scene = new THREE.Scene();
  private floor = contactShadow();
  /** made when it's first needed */
  private room?: THREE.Group;
  readonly camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(HALF_VIEW_M / DISTANCE_M)), 1, 1, 20);

  constructor() {
    // the next picture is drawn by a new one
    this.renderer.onDeviceLost = () => {
      if (studio === this) studio = undefined;
    };
    this.renderer.setClearColor(0x000000, 0);
    this.camera.position.copy(LOOK_AT).addScaledVector(FROM, DISTANCE_M);
    this.camera.lookAt(LOOK_AT);
    const key = new THREE.DirectionalLight('#fff1da', 2.3);
    key.position.set(-4, 6, 5);
    // from behind, so a dark kit stands out from a dark card
    const rim = new THREE.DirectionalLight('#b9c8ff', 1.5);
    rim.position.set(3, 3, -5);
    this.scene.add(new THREE.HemisphereLight('#e6e9ff', '#6b5a78', 1.3), key, rim, this.floor);
  }

  /**
   * Have a picture for a canvas drawn, in place of any still waiting for it. One at each refresh of the screen: some
   * browsers copy only the first that's drawn in one. Resolves once it's there, and throws if there's no 3D after all, or no longer.
   */
  async shootLater(to: HTMLCanvasElement, shoot: () => void) {
    const was = this.waiting.get(to);
    if (was) {
      was.shoot = shoot;
      return was.done;
    }
    let finish = () => {};
    let fail: (e: unknown) => void = () => {};
    const done = new Promise<void>((yes, no) => ([finish, fail] = [yes, no]));
    this.waiting.set(to, { shoot, done, finish, fail });
    await (this.started ??= start(this.renderer, false));
    void this.work();
    return done;
  }

  forget(to: HTMLCanvasElement) {
    this.waiting.get(to)?.finish();
    this.waiting.delete(to);
  }

  /** Give back all it has on the graphics card. */
  async close() {
    // not while it's still getting hold of that
    await this.started?.catch(() => {});
    for (const o of this.room ? [this.floor, this.room] : [this.floor]) disposeTree(o);
    letGo(this.renderer);
  }

  private async work() {
    if (this.busy) return;
    this.busy = true;
    while (this.waiting.size) {
      await new Promise(requestAnimationFrame);
      const [next] = this.waiting;
      if (!next) break;
      this.waiting.delete(next[0]);
      try {
        next[1].shoot();
        next[1].finish();
      } catch (e) {
        // the graphics card is gone, or has no room: the ones after it may still work out
        next[1].fail(e);
      }
    }
    this.busy = false;
  }

  /** Draw one rider, `w` × `h` pixels, onto a canvas of that size: `half` the height in view (m), round `at`. `inRoom` puts them in the workshop. */
  shoot(rider: THREE.Object3D, turn: number, half: number, to: CanvasRenderingContext2D, w: number, h: number, { at = LOOK_AT, inRoom = false } = {}) {
    const size = this.renderer.getSize(new THREE.Vector2());
    // only ever grown: two portraits of different sizes can be on screen, and resizing is slow
    if (w > size.x || h > size.y) this.renderer.setSize(Math.max(w, size.x), Math.max(h, size.y), false);
    this.renderer.setViewport(0, 0, w, h);
    this.camera.aspect = w / h;
    this.camera.zoom = HALF_VIEW_M / half;
    this.camera.position.copy(at).addScaledVector(FROM, DISTANCE_M);
    this.camera.updateProjectionMatrix();
    this.floor.rotation.y = rider.rotation.y = turn;
    this.scene.add(rider);
    if (inRoom && !this.room) {
      this.room = workshop();
      this.room.rotation.y = Math.atan2(FROM.x, FROM.z);
    }
    if (inRoom) this.scene.add(this.room!);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(rider);
    if (inRoom) this.scene.remove(this.room!);
    to.clearRect(0, 0, w, h);
    to.drawImage(this.renderer.domElement, 0, 0, w, h, 0, 0, w, h);
  }
}

/** a soft dark patch on the ground under the wheels */
function contactShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.6)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.position.y = 0.002;
  return m;
}

let studio: Studio | undefined;
/** how many pictures are on show, or being drawn */
let pictures = 0;
let closing = 0;

/** Open the studio if it's closed, until as many call `leave`. */
function enter() {
  pictures++;
  clearTimeout(closing);
  return (studio ??= new Studio());
}

/** It holds up to 50 MB, which a ride has better use for. */
function leave() {
  if (--pictures) return;
  closing = window.setTimeout(() => {
    void studio?.close();
    studio = undefined;
  }, CLOSE_AFTER_MS);
}

const halfFor = (look: Look) => HALF_VIEW_M * (look.wings === 'off' ? 1 : WINGSPAN);
/** What a whole rider's picture is taken with, for what goes behind it to fit (workshopView.ts). */
export const PORTRAIT_CAMERA = { at: LOOK_AT, from: FROM, distance: DISTANCE_M, half: HALF_VIEW_M, wings: WINGSPAN };

/** How to show off each part: what to look at, how much of it (half the height, m), and how far the rider is turned. */
interface Closeup {
  spot?: Parameters<RiderModel['spot']>[0];
  half?: number;
  turn?: number;
  /** without the rider in the way */
  bike?: boolean;
  /** what to look at, for what isn't on the rider: where it is on a bike (bikeGeometry.ts) */
  at?: [number, number, number];
}
const SIDE_ON = 0.4;
const WHOLE_BIKE: Closeup = { bike: true, at: [0, 0.5, 0.05], half: 0.67, turn: SIDE_ON };
const CLOSEUPS: Record<Slot, Closeup> = {
  frame: WHOLE_BIKE,
  paint: { bike: true, at: [0, 0.56, 0.02], half: 0.4, turn: SIDE_ON },
  wheels: WHOLE_BIKE,
  tanWalls: WHOLE_BIKE,
  rearDisc: WHOLE_BIKE,
  frontDisc: WHOLE_BIKE,
  tape: { bike: true, at: [0, 0.84, 0.52], half: 0.2 },
  chain: { bike: true, at: [-0.05, 0.31, -0.22], half: 0.26, turn: SIDE_ON },
  head: { spot: 'head', half: 0.21 },
  glasses: { spot: 'head', half: 0.17, turn: -0.35 },
  design: { spot: 'chest', half: 0.38, turn: 0.9 },
  kit: { spot: 'chest', half: 0.38 },
  accent: { spot: 'chest', half: 0.38 },
  sleeves: { spot: 'arm', half: 0.26 },
  socks: { spot: 'ankle', half: 0.2, turn: SIDE_ON },
  shoes: { spot: 'ankle', half: 0.17, turn: SIDE_ON },
  glow: {},
  wings: { spot: 'chest', half: 0.68, turn: 0.35 },
  sparkles: {},
  trail: { at: [0, 0.62, -0.95], half: 0.72, turn: SIDE_ON },
};

/** Draw a close-up of one part of a look, once. */
export async function drawPart(canvas: HTMLCanvasElement, look: Look, slot: Slot) {
  const { spot, at, half = halfFor(look), turn = 0, bike } = CLOSEUPS[slot];
  const rider = new RiderModel(look);
  rider.update(2, (STILL_CRANK / (Math.PI * 4)) * 60, 0, RUSH_MPS);
  if (bike) rider.dismount();
  const to = spot ? rider.spot(spot) : at ? new THREE.Vector3(at[0], at[1] + RAISE_M, at[2]) : LOOK_AT.clone();
  if (spot || at) to.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const by = enter();
  try {
    await by.shootLater(canvas, () => by.shoot(rider.group, turn, half, canvas.getContext('2d')!, canvas.width, canvas.height, { at: to }));
  } finally {
    leave();
    disposeTree(rider.group);
  }
}

export class Portrait {
  private rider: RiderModel;
  private to: CanvasRenderingContext2D;
  private half: number;
  private inRoom: boolean;
  /** how far the rider is turned from the usual view (radians) */
  turn = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    { look, mood, inRoom = false }: { look: Look; mood: Mood; inRoom?: boolean },
  ) {
    this.to = canvas.getContext('2d')!;
    this.rider = new RiderModel(look);
    this.half = halfFor(look);
    this.inRoom = inRoom;
    this.rider.nod(NOD[mood]);
    // long enough for the trail to have built up
    this.rider.update(2, (STILL_CRANK / (Math.PI * 4)) * 60, 0, RUSH_MPS);
    enter();
  }

  /** `dt` seconds on, at a cadence (rpm) and a speed (km/h). Resolves once it's drawn; throws if there's no 3D after all. */
  draw(dt: number, cadence: number, kph: number) {
    this.rider.update(dt, cadence, kph / 3.6, RUSH_MPS);
    const by = (studio ??= new Studio());
    return by.shootLater(this.canvas, () => by.shoot(this.rider.group, this.turn, this.half, this.to, this.canvas.width, this.canvas.height, { inRoom: this.inRoom }));
  }

  dispose() {
    studio?.forget(this.canvas);
    leave();
    disposeTree(this.rider.group);
  }
}
