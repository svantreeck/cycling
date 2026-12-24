/**
 * The 3D rider as a small picture on a clear background, for the menus and popups.
 *
 * One WebGL renderer draws every portrait and each is copied onto its own plain canvas: browsers allow only a few
 * WebGL canvases at once, and the title gallery alone has seven.
 */
import * as THREE from 'three';
import type { Look } from '../game/look';
import type { Mood } from '../components/FlatAvatar';
import { RiderModel } from './rider';
import { disposeTree } from './riderParts';

/** how far the head hangs, by how fresh the rider is (radians) */
const NOD: Record<Mood, number> = { fresh: -0.08, neutral: 0, tired: 0.24, exhausted: 0.42 };
/** half the height of what's in view (m), and how much more it takes to fit wings in */
const HALF_VIEW_M = 0.89;
const WINGSPAN = 1.15;
const LOOK_AT = new THREE.Vector3(0, 0.81, 0.02);
/** from the rider's right and a little ahead, where the chain and the kit both show */
const FROM = new THREE.Vector3(-1, 0.2, 0.42).normalize();
const DISTANCE_M = 7;
/** where the pedals stand in a still picture: one foot forward, one back */
const STILL_CRANK = Math.PI * 0.42;

/** the trail streams as if they were riding, however slowly the wheels turn (m/s) */
const RUSH_MPS = 4;

class Studio {
  readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  readonly scene = new THREE.Scene();
  private floor = contactShadow();
  readonly camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(HALF_VIEW_M / DISTANCE_M)), 1, 1, 20);

  constructor() {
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

  /** Draw one rider, `w` × `h` pixels, onto a canvas of that size, with `room` times the usual view round them. */
  shoot(rider: THREE.Object3D, turn: number, room: number, to: CanvasRenderingContext2D, w: number, h: number) {
    const size = this.renderer.getSize(new THREE.Vector2());
    // only ever grown: two portraits of different sizes can be on screen, and resizing is slow
    if (w > size.x || h > size.y) this.renderer.setSize(Math.max(w, size.x), Math.max(h, size.y), false);
    this.renderer.setViewport(0, 0, w, h);
    this.camera.aspect = w / h;
    this.camera.zoom = 1 / room;
    this.camera.updateProjectionMatrix();
    this.floor.rotation.y = rider.rotation.y = turn;
    this.scene.add(rider);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(rider);
    to.clearRect(0, 0, w, h);
    // the viewport starts at the bottom left
    to.drawImage(this.renderer.domElement, 0, this.renderer.domElement.height - h, w, h, 0, 0, w, h);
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

export class Portrait {
  private rider: RiderModel;
  private to: CanvasRenderingContext2D;
  private room: number;
  /** how far the rider is turned from the usual view (radians) */
  turn = 0;

  /** Throws if there's no WebGL after all. */
  constructor(
    private canvas: HTMLCanvasElement,
    { look, mood }: { look: Look; mood: Mood },
  ) {
    studio ??= new Studio();
    this.to = canvas.getContext('2d')!;
    this.rider = new RiderModel(look);
    this.room = look.wings === 'off' ? 1 : WINGSPAN;
    this.rider.nod(NOD[mood]);
    // long enough for the trail to have built up
    this.rider.update(2, (STILL_CRANK / (Math.PI * 4)) * 60, 0, RUSH_MPS);
  }

  /** `dt` seconds on, at a cadence (rpm) and a speed (km/h) */
  draw(dt: number, cadence: number, kph: number) {
    this.rider.update(dt, cadence, kph / 3.6, RUSH_MPS);
    studio!.shoot(this.rider.group, this.turn, this.room, this.to, this.canvas.width, this.canvas.height);
  }

  dispose() {
    disposeTree(this.rider.group);
  }
}
