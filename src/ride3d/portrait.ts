/** The 3D rider as a small picture on a clear background, for the menus and popups: all of them, or a close-up of a part. */
import * as THREE from 'three/webgpu';
import type { Look, Slot } from '../game/look';
import type { Mood } from '../components/FlatAvatar';
import { RAISE_M } from './bikeGeometry';
import { RiderModel } from './rider';
import { disposeTree } from './riderParts';
import { Picture, type Shot } from './studio';
import { length, max, min, uv } from './tsl';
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
/** where the pedals stand in a still picture: one foot forward, one back */
const STILL_CRANK = Math.PI * 0.42;

/** the trail streams as if they were riding, however slowly the wheels turn (m/s) */
const RUSH_MPS = 4;

/** What's in every picture of a rider, but for the rider. */
class Scenery {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(HALF_VIEW_M / DISTANCE_M)), 1, 1, 20);
  private floor = contactShadow();
  /** made when it's first needed */
  private room?: THREE.Group;
  private rider?: THREE.Object3D;

  constructor() {
    this.camera.position.copy(LOOK_AT).addScaledVector(FROM, DISTANCE_M);
    this.camera.lookAt(LOOK_AT);
    const key = new THREE.DirectionalLight('#fff1da', 2.3);
    key.position.set(-4, 6, 5);
    // from behind, so a dark kit stands out from a dark card
    const rim = new THREE.DirectionalLight('#b9c8ff', 1.5);
    rim.position.set(3, 3, -5);
    this.scene.add(new THREE.HemisphereLight('#e6e9ff', '#6b5a78', 1.3), key, rim, this.floor);
  }

  /** One rider, turned that far: `half` the height in view (m), round `at`. `inRoom` puts them in the workshop. */
  show(rider: THREE.Object3D, turn: number, half: number, { at = LOOK_AT, inRoom = false } = {}): Shot {
    const { scene, camera } = this;
    this.rider?.removeFromParent();
    scene.add((this.rider = rider));
    this.floor.rotation.y = rider.rotation.y = turn;
    if (inRoom && !this.room) {
      scene.add((this.room = workshop()));
      this.room.rotation.y = Math.atan2(FROM.x, FROM.z);
    }
    if (this.room) this.room.visible = inRoom;
    camera.zoom = HALF_VIEW_M / half;
    camera.position.copy(at).addScaledVector(FROM, DISTANCE_M);
    return this;
  }
}
let scenery: Scenery | undefined;
const show = (...how: Parameters<Scenery['show']>) => (scenery ??= new Scenery()).show(...how);

/** a soft dark patch on the ground under the wheels */
function contactShadow() {
  const m = new THREE.MeshBasicNodeMaterial({ color: '#000000', transparent: true, depthWrite: false });
  // from the middle to the edge, 0…1: darkest there, half that a little more than halfway, and gone
  const out = length(uv().sub(0.5)).mul(2);
  m.opacityNode = max(0, min(out.mul(-0.545).add(0.6), out.oneMinus().mul(0.667)));
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.3).rotateX(-Math.PI / 2), m);
  patch.position.y = 0.002;
  return patch;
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

/** A rider with their feet where they are in a still picture. */
function sitter(look: Look) {
  const rider = new RiderModel(look);
  // long enough for the trail to have built up
  rider.update(2, (STILL_CRANK / (Math.PI * 4)) * 60, 0, RUSH_MPS);
  return rider;
}
const letGoOf = (rider: RiderModel | undefined) => {
  if (!rider) return;
  rider.group.removeFromParent();
  disposeTree(rider.group);
};

/** Draw a close-up of one part of a look, once. */
export async function drawPart(canvas: HTMLCanvasElement, look: Look, slot: Slot) {
  const { spot, at, half = halfFor(look), turn = 0, bike } = CLOSEUPS[slot];
  let rider: RiderModel | undefined;
  let to: THREE.Vector3 | undefined;
  const picture = new Picture(canvas, () => {
    if (!rider) {
      rider = sitter(look);
      if (bike) rider.dismount();
      to = spot ? rider.spot(spot) : at && new THREE.Vector3(at[0], at[1] + RAISE_M, at[2]);
      to?.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    }
    return show(rider.group, turn, half, { at: to });
  });
  try {
    await picture.draw();
  } finally {
    picture.dispose();
    letGoOf(rider);
  }
}

/** The whole rider. One that `moves` can be drawn many times a second. */
export class Portrait {
  private rider?: RiderModel;
  private picture: Picture;
  /** how far the rider is turned from the usual view (radians) */
  turn = 0;
  /** since the last picture (s), and how they've ridden */
  private dt = 0;
  private pace = { cadence: 0, mps: 0 };

  constructor(canvas: HTMLCanvasElement, { look, mood, inRoom = false, moves = false }: { look: Look; mood: Mood; inRoom?: boolean; moves?: boolean }) {
    const half = halfFor(look);
    this.picture = new Picture(
      canvas,
      () => {
        if (!this.rider) {
          this.rider = sitter(look);
          this.rider.nod(NOD[mood]);
        }
        this.rider.update(this.dt, this.pace.cadence, this.pace.mps, RUSH_MPS);
        this.dt = 0;
        return show(this.rider.group, this.turn, half, { inRoom });
      },
      moves,
    );
  }

  /** `dt` seconds on, at a cadence (rpm) and a speed (km/h). Resolves once it's drawn; throws if there's no 3D after all. */
  draw(dt: number, cadence: number, kph: number) {
    this.dt += dt;
    this.pace = { cadence, mps: kph / 3.6 };
    return this.picture.draw();
  }

  dispose() {
    this.picture.dispose();
    letGoOf(this.rider);
  }
}
