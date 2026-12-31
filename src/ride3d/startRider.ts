/**
 * You, waiting at the start: the rider in the picture of it on Home, which was taken without one (startPictures.ts). They're
 * seen from where it was taken, and stand in the light there is.
 */
import * as THREE from 'three/webgpu';
import light from '../assets/starts/light.json';
import type { Mood } from '../components/FlatAvatar';
import type { Look } from '../game/look';
import type { StartId } from '../game/world/trip';
import type { Settings } from '../settings';
import { cardBack, openCard, type Card } from './card';
import { startShot } from './chase';
import { RiderModel } from './rider';
import { disposeTree } from './riderParts';
import { ROAD_UP_M } from './roadSurface';
import { PICTURE_ASPECT, RIDER_IN_PICTURE as PART } from './screen';
import { Picture, type Shot } from './studio';

/** What the light on a rider is made of: colors, how strong, and where the sun is from them, so far to their left, up and ahead. */
export interface StartLight {
  /** from above, and from the ground */
  sky: string;
  ground: string;
  around: number;
  sun: string;
  /** 0 if they're in the shade */
  strength: number;
  from: [number, number, number];
  /** how steep the road is (meters up for each ahead) */
  rise: number;
}
const LIGHT = light as unknown as Record<Settings['sky'], Record<StartId, StartLight>>;

/** how far the head hangs, by how fresh the rider is (radians) */
const NOD: Record<Mood, number> = { fresh: -0.08, neutral: 0, tired: 0.24, exhausted: 0.42 };

export class StartRider {
  private rider?: RiderModel;
  private picture: Picture;
  private hear?: Card['hear'];

  /** If the graphics card is lost, the picture goes with it. It's `gone` once there's a card again: for another picture, on a canvas of its own. */
  constructor(
    canvas: HTMLCanvasElement,
    at: { start: StartId; sky: Settings['sky']; look: Look; mood: Mood },
    private gone?: () => void,
  ) {
    this.picture = new Picture(canvas, () => this.pose(at), true);
  }

  async draw() {
    (this.hear = (await openCard()).hear).add(this.lost);
    return this.picture.draw();
  }

  private lost = () => void cardBack().then(() => this.gone?.());

  private pose({ start, sky, look, mood }: ConstructorParameters<typeof StartRider>[1]): Shot {
    const l = LIGHT[sky][start];
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(l.sun, l.strength);
    sun.position.fromArray(l.from);
    // with the same kinds of lights as in the other pictures of riders, made in the same order (portrait.ts), the same shaders will do
    const none = new THREE.DirectionalLight('#000000', 0);
    scene.add(new THREE.HemisphereLight(l.sky, l.ground, l.around), sun, none);

    const rider = (this.rider ??= new RiderModel(look));
    rider.group.position.y = ROAD_UP_M;
    rider.face({ x: 0, y: l.rise, z: 1 }, 0);
    rider.nod(NOD[mood]);
    // as they are when the ride begins
    rider.update(0, 0, 0);
    scene.add(rider.group);

    // the road goes straight ahead from where they are
    const { pos, look: to, fov } = startShot({ x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.5, 30);
    camera.position.copy(pos);
    camera.lookAt(to);
    // the canvas has only a part of the picture, which lies like this in one as tall that's as wide for its height as the canvas
    const aspect = (PART.w * PICTURE_ASPECT) / PART.h;
    camera.setViewOffset(aspect, 1, (PART.x - 0.5) * PICTURE_ASPECT + aspect / 2, PART.y, PART.w * PICTURE_ASPECT, PART.h);
    return { scene, camera };
  }

  dispose() {
    this.gone = undefined;
    this.hear?.delete(this.lost);
    this.picture.dispose();
    if (this.rider) disposeTree(this.rider.group);
  }
}
