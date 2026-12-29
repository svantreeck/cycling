/**
 * Points of interest along a route: farms, windmills, villages, ponds, wind turbines, a grain elevator, a snowmobile shop,
 * fire lookouts, cabins, fields of sheep, cows, horses, flowers, fruit trees and vines, deer, cafés, chapels, a ruined
 * abbey, observatories, campsites, sawmills and the places in country/ (placed by landmarkPlan.ts), plus things that follow
 * the road (poplar avenues, lanterns up the climbs, crowds and bunting at the start line and summits) and hot-air balloons
 * in the sky.
 *
 * Everything is built from primitives at load time, like the rest of the world. Each landmark's static parts are
 * merged into one mesh (and its lit windows into a second), so a whole village is two draw calls; things that move
 * (sails, rotors, balloons, smoke, crowds) are kept apart and animated in update().
 */
import * as THREE from 'three/webgpu';
import { FIELD, TERMINAL } from './airfield/land';
import { ARCH, MEADOW } from './faire/land';
import { onPath, type Door, type DoorPath, type Paving } from './pathPlan';
import { lapPos, routeAt, segmentsOf, type Route, type LandId } from '../game/routes';
import { cow, deer, horse, sheep, type Beast, type SheepPose } from './animals';
import { cafeTable, camperVan, chalkboard, domeTent, lampLine, picnicTable, ridgeTent, woodpile } from './camp';
import { clad, cladRound, lit, type Covering } from './coverings';
import { CABIN, dogCamp } from './country/dogs';
import { farmStand, STAND_WORN } from './country/farmStand';
import { harvest, HARVEST_WORN } from './country/harvest';
import { BARN_WORN, roundBarn } from './country/roundBarn';
import { school, SCHOOL, SCHOOL_WORN } from './country/school';
import { painted } from './country/sheets';
import { viewpoint, VIEW_WORN } from './country/viewpoint';
import { TOWER_WORN, waterTower } from './country/waterTower';
import type { Yard } from './country/yard';
import { elevator, YARD, YARD_WORN } from './elevator';
import { boughs, downhill } from './foliage';
import { FRUITS, lavender, orchard, sunflowers, tulips, vines } from './fields';
import { frontDoor, house, type HouseSpec } from './houses';
import { BLOB, BOX, CONE4, CONE8, cyl, CYL12, CYL8, DOME, Kit, LEAFY, pick, rng, ROCK, shade, SLAB, type Col } from './kit';
import { crowdZones, planBalloons, sceneryOf, type Placed, avenueSpots, POPLAR_R } from './landmarkPlan';
import { lively } from './effects';
import { nearOnly } from './far';
import { LOOK } from './looks';
import type { Steps } from './steps';
import { fineShadow } from './sunShadow';
import { rowingBoat } from './lake/boats';
import { wallSide } from './lake/wall';
import { POST_CLEAR_M, POST_M, TIMBER } from './gates';
import { gatesFor } from './signs';
import { asLight, FIRE } from './lights';
import { gridHeightAt, smooth, type Terrain, type TerrainGrid } from './terrain';
import type { Reflections } from './reflections';
import { boulder, hewn } from './rocks';
import { lakeSurface, waterMaterial } from './water';
import { awning, belfry, BLOOMS, clock, door, onWall, pane, portal, rose } from './openings';
import { RUN_L } from './roadsidePlan';
import { gable, spire, type Roof } from './roofs';
import { blades, sails, TURNS } from './rotors';
import { abbey } from './stonework';
import { Laps, shopBoard, SHOP_DOOR, sledShop, trailRound } from './ember/snowmobiles';
import { trodden } from './ember/snow';
import { block, drum, face, fieldPillar, fieldWall, fitted } from './walls';
import { Folk, type Person } from './folk';
import { forBeach, forSnow } from './holidayClothes';
import { parkedBike } from './parkedBike';
import { outlineOf, waterOf } from './pondShape';
import { LOCAL_SIZE, LOCALS, LOCALS_SEEN, LOG_OUT_M, LOGS, type Local } from './locals';
import { GARDEN, GATE_HALF, hasLanes, homesOf, LAMPS, WELL } from './village';
import { TALL_M, Weebles } from './weeble';
import { WIDE } from './egg';
import { moves } from './scenery';
import { eitherSide } from './shaders';
import { slopeOn } from './slopes';
import { wornEarth, wornShape } from './worn';

interface Look {
  walls: string[];
  roofs: Roof[];
  /** doors and shutters */
  accents: string[];
  /** a timber frame on some of the cottages */
  beams?: string;
  /** a windmill's tower */
  mill: string;
  stone: string;
  wood: string;
}

const LOOKS: Record<LandId, Look> = {
  valley: {
    walls: ['#efe6d2', '#e8d7b5', '#f3efe6', '#d9c3a0'],
    roofs: [
      { of: 'clay', color: '#b0533a' },
      { of: 'clay', color: '#964835' },
      { of: 'asphalt', color: '#5b5f6e' },
      { of: 'shake', color: '#8a7054' },
    ],
    accents: ['#2f6a5a', '#8a3b2f', '#34567f', '#6b4a33'],
    mill: '#ece6d6',
    stone: '#9c9384',
    wood: '#6b4a33',
  },
  rolling: {
    walls: ['#ece4d4', '#d6c6a8', '#c9b48c', '#e6dccb'],
    roofs: [
      { of: 'thatch', color: '#b89a5c' },
      { of: 'thatch', color: '#a3885a' },
      { of: 'slate', color: '#5f6577' },
      { of: 'shake', color: '#86694c' },
    ],
    accents: ['#3b2a22', '#2f5a3c', '#7a3a2c', '#3f4f6a'],
    beams: '#4a3527',
    mill: '#a8553a',
    stone: '#a29a8a',
    wood: '#6b4a33',
  },
  emberwood: {
    walls: ['#7a5236', '#8a6040', '#6b4a33', '#9a7250'],
    roofs: [
      { of: 'shake', color: '#6b5444' },
      { of: 'shake', color: '#574539' },
      { of: 'asphalt', color: '#37543f' },
      { of: 'metal', color: '#7a4032' },
    ],
    accents: ['#8a2f26', '#2f4a3a', '#c08a3a', '#3b2a22'],
    mill: '#8a6040',
    stone: '#857c70',
    wood: '#5a3d2a',
  },
  lake: {
    walls: ['#efe2c8', '#e6b98a', '#e9d3a8', '#d9a08a'],
    roofs: [
      { of: 'clay', color: '#b9603f' },
      { of: 'clay', color: '#a35038' },
      { of: 'clay', color: '#c47049' },
      { of: 'slate', color: '#666c7a' },
    ],
    accents: ['#2c6f73', '#3f6b45', '#34567f', '#8a4a2f'],
    mill: '#ece6d6',
    stone: '#a39c90',
    wood: '#6b4a33',
  },
  jade: {
    walls: ['#f2ead8', '#e9dcc2'],
    roofs: [{ of: 'slate', color: '#4c5a66' }],
    accents: ['#b23a2e'],
    mill: '#ece6d6',
    stone: '#a09a8e',
    wood: '#6b4632',
  },
};
/** churches, chapels and towers */
const SLATE: Roof = { of: 'slate', color: '#5b6274' };
const TIN: Roof = { of: 'metal', color: '#8b939b' };

const SHIRTS = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ffffff', '#e67e22', '#9b59b6', '#1abc9c', '#ff6f91', '#34495e'];
const PENNANTS = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ffffff', '#e67e22'];
const BRIGHT = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#e67e22', '#9b59b6', '#1abc9c', '#ff6f91'];
const BALLOONS: [string, string][] = [
  ['#e74c3c', '#f1c40f'],
  ['#3498db', '#ffffff'],
  ['#9b59b6', '#f39c12'],
  ['#2ecc71', '#f1c40f'],
  ['#e67e22', '#2c3e50'],
  ['#ff6f91', '#ffffff'],
];

/** up to n spots in a hx × hz box round the center, at least `gap` apart */
function scatter(rand: () => number, n: number, hx: number, hz: number, gap: number) {
  const out: [number, number][] = [];
  for (let t = 0; out.length < n && t < n * 30; t++) {
    const x = (rand() * 2 - 1) * hx;
    const z = (rand() * 2 - 1) * hz;
    if (!out.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) out.push([x, z]);
  }
  return out;
}

/** Ground without grass, in a landmark's own measures: round spots, and ways from one to another, so wide to each side. */
interface Bare {
  rounds: readonly (readonly [x: number, z: number, r: number])[];
  ways: readonly (readonly [x0: number, z0: number, x1: number, z1: number, half: number])[];
  /** of what color, if it isn't the land's earth */
  color?: string;
}

export interface LandmarkOpts {
  /** paths dug through the snow */
  paths?: DoorPath[];
  route: Route;
  terrain: Terrain;
  grid: TerrainGrid;
  plan: Placed[];
  dusk: boolean;
  low: boolean;
  reflections?: Reflections;
  /** is there snow at this height? */
  snowy?: (y: number) => boolean;
}

export class Landmarks {
  readonly group = new THREE.Group();
  /** for the ponds */
  private clock = { value: 0 };
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  /** for thin things on the move: flags in hands, sails, rotors */
  private moving = lively(this.solid.clone());
  private glowMat = asLight(new THREE.MeshBasicMaterial({ vertexColors: true }));
  private window: string;
  private look: Look;
  /** things that turn: about their z axis (sails, rotors) or y (an observatory's dome) */
  private spinners: { obj: THREE.Object3D; speed: number; y?: boolean }[] = [];
  private flames: { obj: THREE.Object3D; phase: number }[] = [];
  private balloons: { obj: THREE.Object3D; base: THREE.Vector3; phase: number; burner: THREE.Object3D }[] = [];
  private emitters: THREE.Vector3[] = [];
  private smoke?: THREE.InstancedMesh;
  /** the crowd in each place, and where along the road it is */
  private crowds: { d: number; weebles: Weebles; flags?: THREE.InstancedMesh; people: Fan[]; cheering: boolean }[] = [];
  /** those who live, work or call at each landmark */
  private folk: Folk[] = [];
  /** and those on snowmobiles */
  private laps: Laps[] = [];
  private dummy = new THREE.Object3D();

  constructor(private o: LandmarkOpts) {
    this.window = o.dusk ? '#ffcf6b' : '#5d6a7a';
    this.look = LOOKS[o.route.land];
  }

  /** Everything in the group, a landmark at a time. */
  *build(): Steps {
    const { o } = this;
    const builders: Record<Placed['kind'], (k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) => void> = {
      farm: (k, g, p, r) => this.farm(k, g, p, r),
      windmill: (k, g, p, r, grp) => this.windmill(k, g, p, r, grp),
      village: (k, g, p) => this.village(k, g, p),
      pond: (k, _g, p, r, grp) => this.pond(k, p, r, grp),
      turbine: (k, g, p, r, grp) => this.turbine(k, g, p, r, grp),
      elevator: (k, g, p, r, grp) => this.elevator(k, g, p, r, grp),
      snowmobiles: (k, g, p, r, grp) => this.snowmobiles(k, g, p, r, grp),
      watertower: (...at) => this.country(...at, waterTower, TOWER_WORN),
      roundbarn: (...at) => this.country(...at, roundBarn, BARN_WORN),
      farmstand: (...at) => this.country(...at, farmStand, STAND_WORN),
      harvester: (...at) => this.country(...at, harvest, HARVEST_WORN),
      schoolhouse: (...at) => this.country(...at, school, SCHOOL_WORN),
      viewpoint: (...at) => this.country(...at, viewpoint, VIEW_WORN),
      sleddogs: (k, g, p, r, grp) => {
        this.country(k, g, p, r, grp, dogCamp);
        this.house(k, g, p, CABIN.x, CABIN.z, { ...CABIN, h: 3, kind: 'cabin', wall: '#8a6040', roof: this.look.roofs[0], roofH: 2.8, accent: '#8a2f26', chimney: true, smoke: true });
      },
      boulders: (k, _g, p, r) => this.boulders(k, p, r),
      lookout: (k, g, p) => this.lookout(k, g, p),
      cabins: (k, g, p, r, grp) => this.cabins(k, g, p, r, grp),
      sheep: (k, _g, p, r) => this.sheepField(k, p, r),
      cows: (k, _g, p, r) => this.cows(k, p, r),
      horses: (k, g, p, r) => this.horses(k, g, p, r),
      deer: (k, _g, p, r) => this.deer(k, p, r),
      orchard: (k, _g, p, r) => this.orchard(k, p, r),
      flowers: (k, _g, p, r) => this.flowers(k, p, r),
      vineyard: (k, g, p, r) => this.vineyard(k, g, p, r),
      cafe: (k, g, p, r) => this.cafe(k, g, p, r),
      chapel: (k, g, p, r) => this.chapel(k, g, p, r),
      abbey: (k, g, p, r) => abbey(this.site(k, g, p, r)),
      observatory: (k, g, p, r, grp) => this.observatory(k, g, p, r, grp),
      campsite: (k, g, p, r, grp) => this.campsite(k, g, p, r, grp),
      sawmill: (k, g, p, r) => this.sawmill(k, g, p, r),
      // scenes of their own (lake/waterPark.ts, airfield/scene.ts, faire/scene.ts)
      waterpark: () => {},
      airfield: () => {},
      faire: () => {},
      castle: () => {},
      paddock: () => {},
      henge: () => {},
    };
    for (const p of o.plan) {
      const grp = new THREE.Group();
      grp.position.set(p.x, p.y, p.z);
      grp.rotation.y = p.rot;
      grp.scale.setScalar(SCALE[p.kind]);
      grp.updateMatrixWorld();
      const solid = new Kit();
      if (o.snowy?.(p.y)) solid.snowy = () => true;
      const glow = new Kit();
      const smokeFrom = this.emitters.length;
      builders[p.kind](solid, glow, p, rng(p.seed), grp);
      // chimney tops were noted in the landmark's own coordinates
      for (let i = smokeFrom; i < this.emitters.length; i++) grp.localToWorld(this.emitters[i]);
      this.addKits(grp, solid, glow);
      this.group.add(grp);
      this.locals(p);
      yield;
    }
    this.buildAvenues();
    yield;
    this.buildRoadside();
    yield;
    this.buildBalloons();
    if (!o.low) {
      this.buildSmoke();
    }
  }

  private turns: Record<string, number> = {};

  /** the next of a few looks for a kind, so a route's fields and cafés differ from one another */
  private variant<T>(kind: string, xs: readonly T[]): T {
    const n = (this.turns[kind] = (this.turns[kind] ?? -1) + 1);
    return xs[(n + this.o.route.land.length) % xs.length];
  }

  private addKits(parent: THREE.Object3D, solid: Kit, glow?: Kit) {
    const s = solid.build(this.solid);
    if (s) {
      // and its roofs, which hang from it
      s.traverse((m) => (m.castShadow = !this.o.low));
      parent.add(s);
    }
    const g = glow?.build(this.glowMat);
    if (g) parent.add(g);
    return s;
  }

  /** the height of each landmark's own floor, and those who are part of its building, noted as it's built */
  private floors = new Map<Placed, number>();
  private seated: Local[] = [];

  /** The people there. */
  private locals(p: Placed) {
    const list = [...(LOCALS[p.kind] ?? []), ...this.seated.splice(0)];
    if (!list.length) return;
    const S = SCALE[p.kind];
    const [c, s] = [Math.cos(p.rot), Math.sin(p.rot)];
    /** a local spot in the world; the heights are the ground's, or the floor's */
    const spot = (x: number, z: number, { up = 0, floor }: Local) => ({
      x: p.x + (x * c + z * s) * S,
      y: p.y + ((floor ? (this.floors.get(p) ?? 0) : this.ground(p, x, z)) + up) * S,
      z: p.z + (-x * s + z * c) * S,
    });
    const people = list.map((o): Person => {
      const { x, z, ry = 0, to, sits, does, size = 1, wears, shirt } = o;
      const way = to && Array.from({ length: 9 }, (_, i) => spot(x + ((to[0] - x) * i) / 8, z + ((to[1] - z) * i) / 8, o));
      return { ...spot(x, z, o), ry: p.rot + ry, pose: sits ? 'sit' : undefined, to: way?.[8], ups: way?.map((w) => w.y), does, size: size * LOCAL_SIZE, wears, shirt, speed: size < 1 ? 1.5 : 0.9 };
    });
    const folk = new Folk(this.dressed(people, p, p.seed), p.seed + 11, LOCALS_SEEN);
    if (this.o.low) folk.setLow();
    this.folk.push(folk);
    this.group.add(folk.group);
  }

  /** drop to cheaper rendering, mid-ride */
  setLow() {
    this.folk.forEach((f) => f.setLow());
  }

  // ------------------------------------------------------------ ground

  /** height of the ground as it's drawn under a landmark's local point, in its own (scaled) coordinates, which start at its lowest ground */
  private ground(p: Placed, lx: number, lz: number) {
    const S = SCALE[p.kind];
    const c = Math.cos(p.rot);
    const s = Math.sin(p.rot);
    return (gridHeightAt(this.o.grid, p.x + (lx * c + lz * s) * S, p.z + (-lx * s + lz * c) * S) - p.y) / S;
  }

  /** how far a landmark's local point is from the nearest road */
  private offRoad(p: Placed, lx: number, lz: number) {
    const [c, s, S] = [Math.cos(p.rot), Math.sin(p.rot), SCALE[p.kind]];
    return this.o.terrain.nearest(p.x + (lx * c + lz * s) * S, p.z + (lz * c - lx * s) * S).dist;
  }

  /** the lowest ground under a w×d footprint centered on (lx, lz), turned by ry */
  private base(p: Placed, lx: number, lz: number, w: number, d: number, ry = 0) {
    let y = this.ground(p, lx, lz);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const ax = (a * w) / 2;
      const bz = (b * d) / 2;
      y = Math.min(y, this.ground(p, lx + ax * c + bz * s, lz - ax * s + bz * c));
    }
    return y;
  }

  /** height of the verge beside the road, which slopes from the road edge down to the ground (world.ts buildRoad) */
  private verge(d: number, l: number) {
    const p = routeAt(this.o.route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l, y: this.o.terrain.vergeAt(d, l), ry: Math.atan2(p.dx, p.dz) };
  }

  // ------------------------------------------------------------ buildings
  /** A house on the lowest ground under it, or at `y`, facing ry (houses.ts builds it), with smoke from its chimney if it has a fire lit. */
  private house(k: Kit, g: Kit, p: Placed, lx: number, lz: number, o: Omit<HouseSpec, 'stone' | 'window' | 'roofH'> & { ry?: number; roofH?: number; smoke?: boolean; y?: number }) {
    const ry = o.ry ?? 0;
    const y0 = o.y ?? this.base(p, lx, lz, o.w + 1, o.d + 1, ry);
    for (const kit of [k, g]) kit.push(lx, y0, lz, ry);
    // its own luck, so that its details don't move what's placed after it
    const top = house(k, g, { ...o, roofH: o.roofH ?? o.d * 0.55, stone: this.look.stone, window: this.window }, rng(Math.round(p.seed + lx * 31 + lz * 17)));
    if (top && o.smoke) this.emitters.push(k.point(top.x, top.y, top.z));
    for (const kit of [k, g]) kit.pop();
  }

  /** what's needed to build on uneven ground */
  private site(k: Kit, g: Kit, p: Placed, rand: () => number) {
    return { k, g, rand, glow: this.window, ground: (x: number, z: number) => this.ground(p, x, z), base: (x: number, z: number, w: number) => this.base(p, x, z, w, w) };
  }

  /**
   * A front garden: bushes and flowers under the windows, and a picket fence or a hedge along the front. If no path comes
   * in to the door (paths.ts), it has its own stepping stones. The house is w × d at (lx, lz), facing ry.
   */
  private garden(k: Kit, p: Placed, lx: number, lz: number, ry: number, w: number, d: number, seed: number, hasPath = false) {
    const rand = rng(Math.round(p.seed + seed * 97));
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    const at = (x: number, z: number, draw: (y: number) => void) => {
      const [gx, gz] = [lx + x * c + z * s, lz - x * s + z * c];
      k.push(gx, this.ground(p, gx, gz), gz, ry);
      draw(0);
      k.pop();
    };
    const door = frontDoor(w);
    const deep = GARDEN;
    for (let i = 0; i < 4; i++) {
      // the dice fall the same with a path, so that the rest of the garden does too
      const [off, turn] = [(rand() - 0.5) * 0.3, rand() * 3];
      if (!hasPath) at(door + off, d / 2 + 1.1 + i * 0.85, () => k.add(CYL8, shade(this.look.stone, 1.1), { y: -0.05, ry: turn, sx: 0.95, sy: 0.12, sz: 0.62 }));
    }
    const bloom = pick(rand, BLOOMS);
    for (let x = -w / 2 + 0.4; x < w / 2; x += 0.85) {
      if (Math.abs(x - door) < 1.1) continue;
      // beside the way in, not on it
      at(door + Math.sign(x - door) * Math.max(Math.abs(x - door), GATE_HALF + 0.6), d / 2 + 0.6, () => {
        const size = 0.7 + rand() * 0.5;
        k.add(ROCK, pick(rand, ['#4f7d3a', '#5d8b44', '#3f6e35']), { y: size * 0.3, ry: rand() * 3, sx: size, sy: size, sz: size * 0.8 });
        for (let i = 0; i < 3; i++) k.add(ROCK, bloom, { x: (rand() - 0.5) * size * 0.8, y: size * (0.5 + rand() * 0.25), z: size * (0.1 + rand() * 0.25), sx: 0.2, sy: 0.2, sz: 0.2 });
      });
    }
    const hedge = rand() < 0.4;
    const step = hedge ? 0.9 : 0.42;
    for (const side of [0, -1, 1]) {
      const long = side ? deep : w + 0.8;
      for (let u = step / 2; u < long; u += step) {
        const [x, z] = side ? [side * (w / 2 + 0.4), d / 2 + deep - u] : [-w / 2 - 0.4 + u, d / 2 + deep];
        if (!side && Math.abs(x - door) < GATE_HALF + (hedge ? 0.6 : step / 2)) continue;
        if (hedge) at(x, z, () => k.add(ROCK, pick(rand, ['#3f6e35', '#477a3a']), { y: 0.32, ry: rand() * 3, sx: 1.25, sy: 1.05, sz: 1.15 }));
        else at(x, z, () => {
          k.add(BOX, '#f1ece0', { y: -0.25, sx: 0.15, sy: 1.05, sz: 0.15 });
          for (const h of [0.25, 0.58]) k.add(BOX, '#f1ece0', { y: h, sx: side ? 0.05 : step + 0.04, sy: 0.08, sz: side ? step + 0.04 : 0.05 });
        });
      }
    }
  }
  private farm(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const L = this.look;
    // the barn, with white X-braced doors under a tin roof
    this.house(k, g, p, -8, -5, { w: 12, d: 8, h: 5, kind: 'barn', wall: '#9e3b2f', roof: TIN, roofH: 4.6, door: false });
    const by = this.base(p, -8, -5, 13, 9);
    k.push(-8, by + 0.4, -0.86);
    k.add(BOX, '#f2ede4', { sx: 4.1, sy: 3.9, sz: 0.1 });
    for (const s of [-1, 1]) {
      const x = s * 0.92;
      k.add(BOX, '#7e2f26', { x, y: 0.12, z: 0.06, sx: 1.72, sy: 3.56, sz: 0.1 });
      for (const y of [0.2, 1.8, 3.5]) k.add(BOX, '#f2ede4', { x, y, z: 0.1, sx: 1.72, sy: 0.16, sz: 0.1 });
      for (const [a, b] of [[0.3, 1.85], [1.95, 3.5]]) k.tube(BOX, '#f2ede4', new THREE.Vector3(x - s * 0.78, a, 0.15), new THREE.Vector3(x + s * 0.78, b, 0.15), 0.12);
    }
    // a cupola on the ridge, with a weathercock
    k.add(BOX, '#f2ede4', { y: 9.1, z: -4.14, sx: 1.5, sy: 1.6, sz: 1.5 });
    for (const y of [9.7, 10, 10.3]) k.add(BOX, '#6f7780', { y, z: -4.14, sx: 1.1, sy: 0.12, sz: 1.56 });
    spire(k, TIN, { wide: 2, h: 1.1, sides: 4, y: 10.7, z: -4.14 });
    k.add(BOX, '#2b2e36', { y: 11.7, z: -4.14, sx: 0.07, sy: 1.2, sz: 0.07 });
    k.add(BOX, '#2b2e36', { y: 12.4, z: -4.14, ry: 0.5, sx: 0.9, sy: 0.08, sz: 0.08 });
    k.add(CONE4, '#2b2e36', { y: 12.5, z: -4.14, ry: 0.5, sx: 0.5, sy: 0.5, sz: 0.06 });
    k.pop();
    this.house(k, g, p, 10, 4, { w: 8, d: 6, h: 4.4, wall: pick(rand, L.walls), roof: pick(rand, L.roofs), accent: L.accents[0], chimney: true, smoke: true, ry: -0.2 });
    this.garden(k, p, 10, 4, -0.2, 8, 6, 1);
    // a silo with a domed cap, hoops round it and a ladder up its side
    const sy = this.ground(p, -18, -8) - 1;
    k.push(-18, sy, -8);
    k.add(cyl(16), (_x, y) => (y > 0 ? '#b8c2c8' : '#a9b4ba'), { sx: 4.2, sy: 12, sz: 4.2 });
    for (let y = 1.5; y < 12; y += 1.5) k.add(cyl(16), '#8e9aa2', { y, sx: 4.32, sy: 0.12, sz: 4.32 });
    k.add(DOME, '#8e9aa2', { y: 12, sx: 4.4, sy: 3.4, sz: 4.4 });
    k.push(0, 0, 0, 0.7);
    for (const s of [-0.3, 0.3]) k.add(BOX, '#5f6970', { x: s, y: 1.6, z: 2.24, sx: 0.07, sy: 10.6, sz: 0.07 });
    for (let y = 2; y < 12; y += 0.5) k.add(BOX, '#5f6970', { y, z: 2.24, sx: 0.6, sy: 0.05, sz: 0.05 });
    k.pop();
    k.pop();
    // round hay bales in the field behind, wound tight
    for (let i = 0; i < 7; i++) {
      const x = 4 + rand() * 18;
      const z = -10 - rand() * 12;
      const turn = rand() * 3;
      k.push(x, this.ground(p, x, z) + 0.75, z, turn);
      k.add(CYL12, '#d9b45a', { x: 0.65, rz: Math.PI / 2, sx: 1.6, sy: 1.3, sz: 1.6 });
      for (const [r, c] of [[1.2, '#c49b45'], [0.8, '#e2c06c'], [0.36, '#b98f3c']] as const) k.add(CYL12, c, { x: 0.68 + (1.2 - r) * 0.02, rz: Math.PI / 2, sx: r, sy: 1.36 + (1.2 - r) * 0.04, sz: r });
      k.pop();
    }
    // the gate stands open for the track
    const { x: gx, z: gz, wide } = FARM_GATE;
    this.fence(k, p, -24, gz, gx - wide / 2, gz);
    this.fence(k, p, gx + wide / 2, gz, 24, gz);
    k.push(gx - wide / 2, this.ground(p, gx - wide / 2, gz), gz, 1.25);
    for (const x of [0.08, wide - 0.35]) k.add(BOX, '#f1ece0', { x, y: 0.12, sx: 0.1, sy: 1.2, sz: 0.08 });
    for (let i = 0; i < 5; i++) k.add(SLAB, '#f1ece0', { x: (wide - 0.3) / 2, y: 0.26 + i * 0.24, sx: wide - 0.3, sy: 0.09, sz: 0.05 });
    k.tube(BOX, '#f1ece0', new THREE.Vector3(0.1, 0.24, 0), new THREE.Vector3(wide - 0.4, 1.2, 0), 0.07);
    k.pop();
    for (const e of [-1, 1]) k.add(BOX, '#6a4f38', { x: gx + (e * wide) / 2, y: this.ground(p, gx + (e * wide) / 2, gz) - 0.4, z: gz, sx: 0.3, sy: 2, sz: 0.3 });
    this.fence(k, p, 24, 18, 24, -20);
    this.tractor(k, p, -1.5, 5.5, 0.5);
    // rows of vegetables beside the yard, and hens in it
    for (let r = 0; r < 5; r++)
      for (let z = 0; z < 7; z++) {
        const [x, gz] = [-21 + r * 1.5, 4 + z * 1.4];
        const y = this.ground(p, x, gz);
        k.add(SLAB, '#6a4f38', { x, y, z: gz, sx: 1, sy: 0.24, sz: 1.42 });
        k.add(ROCK, ['#6fa04a', '#8a3f6a', '#5d8b44', '#a9c25a', '#3f7a45'][r], { x, y: y + 0.26, z: gz, ry: z, sx: 0.72, sy: 0.55, sz: 0.72 });
      }
    for (let i = 0; i < 7; i++) {
      const [x, z] = [-10 + rand() * 12, 8 + rand() * 7];
      const c = pick(rand, ['#f4efe4', '#b5653a', '#8a4a2a']);
      k.push(x, this.ground(p, x, z), z, rand() * 6);
      k.add(BLOB, c, { y: 0.4, sx: 0.62, sy: 0.46, sz: 0.42 });
      k.add(CONE4, c, { x: -0.24, y: 0.42, rz: 0.7, sx: 0.2, sy: 0.5, sz: 0.1 });
      k.add(BOX, c, { x: 0.24, y: 0.46, rz: -0.2, sx: 0.17, sy: 0.38, sz: 0.17 });
      k.add(BOX, '#cf3327', { x: 0.32, y: 0.82, sx: 0.16, sy: 0.12, sz: 0.05 });
      k.add(BOX, '#e8a72e', { x: 0.42, y: 0.68, sx: 0.12, sy: 0.07, sz: 0.07 });
      for (const s of [-0.08, 0.08]) k.add(BOX, '#e8a72e', { z: s, sx: 0.04, sy: 0.24, sz: 0.04 });
      k.pop();
    }
  }

  /** a tractor, its nose along +x before turning by ry */
  private tractor(k: Kit, p: Placed, x: number, z: number, ry: number) {
    k.push(x, this.base(p, x, z, 3.4, 2, ry), z, ry);
    const red = '#c23a2a';
    k.add(BOX, red, { x: 0.75, y: 0.75, sx: 1.9, sy: 0.75, sz: 0.8 });
    k.add(BOX, '#e9e2d2', { x: 1.72, y: 0.8, sx: 0.06, sy: 0.6, sz: 0.62 });
    k.add(BOX, '#2f3238', { x: -0.4, y: 0.6, sx: 1.4, sy: 0.4, sz: 0.7 });
    k.add(BOX, '#2f3238', { x: -0.75, y: 1.15, sx: 0.5, sy: 0.14, sz: 0.55 });
    k.add(BOX, '#2f3238', { x: -1, y: 1.2, rz: 0.12, sx: 0.1, sy: 0.5, sz: 0.55 });
    k.add(CYL8, '#2f3238', { x: 1.1, y: 1.5, z: 0.2, sx: 0.12, sy: 0.9, sz: 0.12 });
    k.tube(BOX, '#2f3238', new THREE.Vector3(-0.1, 1.35, 0), new THREE.Vector3(-0.32, 1.75, 0), 0.07);
    k.add(CYL12, '#2f3238', { x: -0.33, y: 1.74, rz: 0.5, sx: 0.5, sy: 0.05, sz: 0.5 });
    for (const e of [-1, 1]) {
      k.add(BOX, red, { x: -0.7, y: 1.5, z: e * 0.72, sx: 1.2, sy: 0.08, sz: 0.4 });
      for (const [wx, r, wide] of [[-0.7, 0.78, 0.42], [1.35, 0.42, 0.26]]) {
        k.add(new THREE.CylinderGeometry(r, r, wide, 14).rotateX(Math.PI / 2), '#26272b', { x: wx, y: r, z: e * 0.78 });
        k.add(new THREE.CylinderGeometry(r * 0.52, r * 0.52, wide + 0.05, 10).rotateX(Math.PI / 2), '#e2b13a', { x: wx, y: r, z: e * 0.78 });
      }
    }
    k.pop();
  }

  /** a post-and-rail fence along a line, following the ground */
  private fence(k: Kit, p: Placed, x0: number, z0: number, x1: number, z1: number, post: Col = '#7a5c43', rail: Col = '#8a6a4d') {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 3);
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      const y = this.ground(p, x, z);
      k.add(BOX, post, { x, y: y - 0.3, z, sx: 0.18, sy: 1.6, sz: 0.18 });
      const at = new THREE.Vector3(x, y, z);
      if (prev) for (const h of [0.55, 1.05]) k.tube(BOX, rail, prev.clone().setY(prev.y + h), at.clone().setY(y + h), 0.1);
      prev = at;
    }
  }

  private windmill(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.ground(p, 0, 0) - 1;
    const H = 11 + rand() * 2;
    drum(k, this.look.stone, 7.4, 4, { y: y - 3 }, 7.4, 8);
    // brick on the rolling hills, boards up in Emberwood, plaster elsewhere
    drum(k, this.look.mill, 4.22, H, { y: y + 1 }, 6.6, 8, ({ rolling: 'brick', emberwood: 'planks' } as const)[this.o.route.land as 'rolling' | 'emberwood'] ?? 'plaster');
    spire(k, { of: 'shake', color: '#5b4a4c' }, { wide: 5.4, h: 3.4, sides: 8, y: y + 1 + H });
    k.add(BOX, '#3b2a22', { y: y + 1, z: 3.1, sx: 1.2, sy: 2.2, sz: 0.4, rx: -0.05 });
    g.add(BOX, this.window, { y: y + 1 + H * 0.45, z: 2.75, sx: 0.7, sy: 0.9, sz: 0.3 });
    g.add(BOX, this.window, { y: y + 1 + H * 0.75, z: 2.35, sx: 0.6, sy: 0.8, sz: 0.3 });
    // the sails turn about an axle pointing at the road
    const rotor = new Kit();
    sails(rotor);
    const m = rotor.build(this.moving)!;
    m.castShadow = !this.o.low;
    m.position.set(0, y + 1 + H + 0.6, 3.3);
    m.rotation.z = rand() * 3;
    grp.add(m);
    this.spinners.push({ obj: moves(m), speed: TURNS.windmill * (0.45 + rand() * 0.2) });
  }

  private village(k: Kit, g: Kit, p: Placed) {
    const L = this.look;
    // the church: a nave running back from the road, a tower at its front and a spire
    const cz = -10;
    const pale = this.o.route.land === 'emberwood' ? '#8f877a' : '#e9e2d2';
    this.house(k, g, p, 0, cz, { w: 14, d: 7.5, h: 6.5, ry: Math.PI / 2, kind: 'church', wall: pale, roof: SLATE, roofH: 4.5, door: false });
    const ty = this.base(p, 0, cz + 8.5, 5, 5);
    for (const kit of [k, g]) kit.push(0, ty, cz + 8.5);
    const stone = shade(pale, 0.9);
    block(k, L.stone, 4.8, 5, 4.8, { y: -4 });
    block(k, stone, 4.2, 13, 4.2, { y: 0.4 });
    for (const a of [-1, 1]) for (const b of [-1, 1]) block(k, stone, 0.7, 10.4, 0.7, { x: a * 2.1, z: b * 2.1 });
    for (const y of [5, 9, 13.2]) k.add(BOX, shade(pale, 0.86), { y, sx: 4.6, sy: 0.24, sz: 4.6 });
    spire(k, SLATE, { wide: 4.9, h: 9.4, sides: 4, y: 13.4 });
    k.add(BOX, '#d4a73a', { y: 22.4, sx: 0.15, sy: 1.6, sz: 0.15 });
    k.add(BOX, '#d4a73a', { y: 23.1, sx: 0.9, sy: 0.15, sz: 0.15 });
    // louvers where the bell hangs, on all four sides, and a clock on the front
    for (let i = 0; i < 4; i++) {
      k.push(0, 0, 0, (i * Math.PI) / 2);
      k.push(0, 10.2, 2.1);
      belfry(k, 1.3, 1.7, pale);
      k.pop();
      k.pop();
    }
    for (const kit of [k, g]) kit.push(0, 7.3, 2.1);
    clock(k, g, 0.9, this.o.dusk ? this.window : '#dcd5c0');
    for (const kit of [k, g]) kit.pop();
    k.push(0, 0.4, 2.12);
    portal(k, 1.6, 2.5, L.stone);
    k.pop();
    for (const kit of [k, g]) kit.pop();
    // cottages round a green with a well
    const ember = this.o.route.land === 'emberwood';
    const lanes = hasLanes(this.o.route, p);
    homesOf(p.seed).forEach(({ x, z, ry, w, d, h, wall, roof, chimney }, i) => {
      this.house(k, g, p, x, z, {
        w,
        d,
        h,
        ry,
        kind: ember ? 'cabin' : 'cottage',
        wall: pick(() => wall, L.walls),
        roof: pick(() => roof, L.roofs),
        accent: L.accents[i % L.accents.length],
        beams: i % 2 ? undefined : L.beams,
        chimney,
        smoke: i % 3 === 0,
        allRound: true,
      });
      if (!ember) this.garden(k, p, x, z, ry, w, d, i + 2, lanes);
    });
    const wy = this.ground(p, WELL.x, WELL.z);
    k.push(WELL.x, wy, WELL.z);
    k.add(CYL12, L.stone, { y: -0.5, sx: 2.2, sy: 1.4, sz: 2.2 });
    k.add(CYL12, shade(L.stone, 1.15), { y: 0.86, sx: 2.44, sy: 0.16, sz: 2.44 });
    k.add(CYL12, '#2b3440', { y: 0.94, sx: 1.7, sy: 0.1, sz: 1.7 });
    for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x: s * 0.9, y: 0.6, sx: 0.17, sy: 2.2, sz: 0.17 });
    k.add(CYL8, '#7a5236', { x: 0.9, y: 2, rz: Math.PI / 2, sx: 0.24, sy: 1.8, sz: 0.24 });
    k.add(BOX, '#d9cba8', { y: 1.3, sx: 0.04, sy: 0.7, sz: 0.04 });
    k.add(cyl(8, 0.5), '#8a6a4d', { y: 1.02, sx: 0.4, sy: 0.36, sz: 0.4 });
    gable(k, { of: 'shake', color: '#7a5f48' }, { w: 2.1, d: 2, h: 0.9, y: 2.75, over: 0.2, eaves: 0.25, trim: '#5a3d2a' });
    k.pop();
    // lamp posts on the green
    for (const [x, z] of LAMPS) {
      const y = this.ground(p, x, z);
      k.add(BOX, '#2b2e36', { x, y: y - 0.3, z, sx: 0.14, sy: 3.4, sz: 0.14 });
      k.add(CYL8, '#2b2e36', { x, y: y - 0.2, z, sx: 0.42, sy: 0.6, sz: 0.42 });
      k.add(CONE4, '#2b2e36', { x, y: y + 3.5, z, sx: 0.6, sy: 0.3, sz: 0.6 });
      g.add(BOX, o_lamp(this.o.dusk), { x, y: y + 3, z, sx: 0.4, sy: 0.5, sz: 0.4 });
      if (this.o.dusk) g.lamp(x, y + 3.25, z, { color: o_lamp(true), reach: 13, pool: 8 });
    }
  }

  private pond(k: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const { rounds, shore } = p.water!;
    const level = p.water!.level - p.y;
    const { reach, rim, longM } = outlineOf(waterOf(rounds), p.rot);
    const long = rounds.length > 1;
    // as many of everything along the shore of a long one as there are on the way round one of 40 m
    const many = (n: number) => (long ? Math.round((n * longM) / 251) : n);
    /** on the road's side of a long one, where what's tall would stand in front of the water */
    const before = (x: number, z: number) => long && this.offRoad(p, x, z) < this.offRoad(p, 0, 0) - rounds[0].r * 0.3;
    // the water reaches just under the bank all round, so the shoreline is wherever the ground meets it
    const water = waterMaterial({ dusk: this.o.dusk, clock: this.clock, color: this.o.dusk ? '#4b4f8c' : '#4f8fc4', reflections: this.o.reflections });
    grp.add(lakeSurface({ x: 0, z: 0, r: rounds[0].r, level }, (x, z) => level - this.ground(p, x, z), water, !this.o.low, outlineOf(rounds, p.rot).rim, 1 + (shore * 0.4) / rounds[0].r));
    // beds of reeds at the water's edge, with bulrushes among them
    for (let i = 0; i < many(11); i++) {
      const at = rand();
      if (before(rim(at).x, rim(at).z) && i % 4) continue;
      const wide = 3 + rand() * 8;
      for (let j = 0; j < wide * 3; j++) {
        const { x: ex, z: ez } = rim((at + ((rand() - 0.5) * wide) / longM + 1) % 1);
        const far = 1 + ((rand() - 0.6) * 3) / Math.hypot(ex, ez);
        const [x, z] = [ex * far, ez * far];
        const tall = 1.6 + rand() * 1.1;
        k.add(REED, pick(rand, ['#5b7a3a', '#6f8a42', '#8a9a4a']), { x, y: level - 0.4, z, rx: (rand() - 0.5) * 0.3, ry: rand() * 3, rz: (rand() - 0.5) * 0.3, sx: 0.2, sy: tall, sz: 0.11 });
        if (j % 5) continue;
        k.add(BOX, '#7a8a4a', { x, y: level - 0.4, z, sx: 0.05, sy: tall + 0.55, sz: 0.05 });
        k.add(CYL8, '#6a4427', { x, y: level + tall - 0.1, z, sx: 0.15, sy: 0.42, sz: 0.15 });
      }
    }
    // rafts of lily pads, some in flower
    for (let i = 0; i < many(9); i++) {
      const at = rim(rand());
      const far = long ? 0.66 + rand() * 0.2 : 0.45 + rand() * 0.42;
      for (let j = 0; j < 6; j++) {
        const [turn, out, s] = [rand() * 6.3, 0.5 + rand() * 2.2, 0.7 + rand() * 0.6];
        const [x, z] = [at.x * far + Math.cos(turn) * out, at.z * far + Math.sin(turn) * out];
        k.add(LILY, pick(rand, ['#4f7d3a', '#5d8f42', '#6a9a4c']), { x, y: level + 0.05, z, ry: rand() * 6, sx: s, sz: s });
        if (j % 3) continue;
        const pink = rand() < 0.5 ? '#f3b3cc' : '#fbf6ee';
        for (let n = 0; n < 5; n++) k.add(CONE4, pink, { x: x + Math.cos(n * 1.26) * 0.09, y: level + 0.08, z: z + Math.sin(n * 1.26) * 0.09, rz: -Math.cos(n * 1.26) * 0.7, rx: Math.sin(n * 1.26) * 0.7, sx: 0.12, sy: 0.3, sz: 0.12 });
        k.add(BLOB, '#f2c63e', { x, y: level + 0.16, z, sx: 0.12, sy: 0.12, sz: 0.12 });
      }
    }
    // stones along its edge
    for (let i = 0; i < many(18); i++) {
      const at = rim(rand());
      const [x, z, s] = [at.x * 1.01, at.z * 1.01, 0.5 + rand() ** 2 * 1.3];
      if (Math.abs(x) > 2.4 || z < 0) boulder(k, pick(rand, ['#98928a', '#8a857c', '#a59d90']), { x, y: Math.max(level, this.ground(p, x, z)) + s * 0.08, z, ry: rand() * 6, sx: s * 1.4, sy: s * 0.8, sz: s }, 0.15);
    }
    // a jetty out from the road side, and a rowing boat tied to it
    const z0 = reach(Math.PI / 2) + 3;
    const z1 = long ? z0 - 17 : reach(Math.PI / 2) * 0.62;
    k.cover('planks', fitted(new THREE.BoxGeometry(1.8, 0.12, z0 - z1).translate(0, 0, (z0 + z1) / 2)), lit({ of: 'planks', color: '#a08462' }), { y: level + 0.5 });
    for (const s of [-1, 1]) {
      k.add(BOX, '#6b513c', { x: s * 0.7, y: level + 0.26, z: (z0 + z1) / 2, sx: 0.14, sy: 0.18, sz: z0 - z1 });
      for (let z = z1 + 0.3, i = 0; z < z0; z += 2.5, i++) k.add(CYL8, '#6b513c', { x: s * 0.95, y: level - 1.5, z, sx: 0.22, sy: i % 3 ? 2.1 : 2.9, sz: 0.22 });
    }
    rowingBoat(k, { x: 2.1, y: level - 0.02, z: z1 + 2.6, ry: 0.08, long: 4, hull: pick(rand, ['#8f4a2f', '#2f6f8a', '#3f7a52']) });
    k.tube(BOX, '#d9cdb0', new THREE.Vector3(0.95, level + 1.1, z1 + 0.3), new THREE.Vector3(1.9, level + 0.4, z1 + 0.8), 0.04);
    // someone's rod and basket at its end
    k.tube(BOX, '#8a5f3c', new THREE.Vector3(-0.5, level + 0.6, z1 + 0.9), new THREE.Vector3(-0.9, level + 2.1, z1 - 2), 0.04);
    k.add(cyl(8, 0.42), '#c09a5e', { x: -0.45, y: level + 0.56, z: z1 + 1.5, sx: 0.5, sy: 0.32, sz: 0.4 });
    // and ducks
    for (let i = 0; i < 7; i++) {
      const a = 1.1 + i * 0.09 + rand() * 0.1;
      const rr = reach(a) * (0.72 - (i % 3) * 0.06);
      duck(k, Math.cos(a) * rr, level, Math.sin(a) * rr, 2.6 + rand() * 0.8, i % 2 === 0);
    }
  }

  private turbine(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.ground(p, 0, 0) - 1;
    const H = 62 + rand() * 8;
    // on a round concrete foot, with a door at the top of its steps
    k.add(cyl(20), '#b5b0a6', { y: y + 0.4, sx: 6.4, sy: 1, sz: 6.4 });
    k.add(cyl(16, 0.28), '#eef0f2', { y, sx: 3.9, sy: H, sz: 3.9 });
    for (const u of [0.33, 0.67]) k.add(cyl(16), '#d5dade', { y: y + H * u, sx: 3.92 * (1 - 0.44 * u), sy: 0.18, sz: 3.92 * (1 - 0.44 * u) });
    k.add(BOX, '#5d6a74', { y: y + 2.1, z: 1.78, sx: 1, sy: 2.1, sz: 0.4 });
    for (let i = 0; i < 4; i++) k.add(BOX, '#8f979d', { y: y + 1.2 + i * 0.22, z: 3.1 - i * 0.32, sx: 1.2, sy: 0.12, sz: 0.34 });
    // the housing: rounded, with vents and a mast for the wind
    k.push(0, y + H + 0.6, -1);
    k.add(new THREE.CylinderGeometry(0.5, 0.42, 1, 10).rotateX(Math.PI / 2), '#e9ecef', { sx: 2.7, sy: 2.6, sz: 6.4 });
    k.add(new THREE.SphereGeometry(0.5, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), '#dfe3e7', { z: -3.15, sx: 2.3, sy: 2.2, sz: 1.6 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(SLAB, '#9aa3ab', { x: s * 1.27, y: 0.15, z: -1 - i * 0.5, sx: 0.08, sy: 0.7, sz: 0.22 });
    k.add(BOX, '#8f979d', { y: 1.1, z: -2.2, sx: 0.09, sy: 1.3, sz: 0.09 });
    k.add(BOX, '#8f979d', { y: 2.3, z: -2.2, sx: 1.1, sy: 0.07, sz: 0.07 });
    k.pop();
    g.add(BOX, '#ff3b30', { y: y + H + 1.8, z: -2.5, sx: 0.4, sy: 0.4, sz: 0.4 });
    const rotor = new Kit();
    blades(rotor);
    const m = rotor.build(this.moving)!;
    m.position.set(0, y + H + 0.6, 2.4);
    m.rotation.z = rand() * 3;
    grp.add(m);
    this.spinners.push({ obj: moves(m), speed: TURNS.turbine * (0.7 + rand() * 0.25) });
  }

  /** a wall of `h` from a to b (local), on the lowest ground along it */
  private wall(k: Kit, p: Placed, a: [number, number], b: [number, number], h: number, t: number, color: Col) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const y = Math.min(this.ground(p, ...a), this.ground(p, ...b), this.ground(p, mx, mz));
    block(k, color, len, h + 3, t, { x: mx, y: y - 3, z: mz, ry });
    k.add(BOX, shade(color, 1.18), { x: mx, y: y + h, z: mz, ry, sx: len + 0.1, sy: 0.14, sz: t + 0.16 });
  }

  private boulders(k: Kit, p: Placed, rand: () => number) {
    // one far bigger than the rest, half sunk in the grass, with moss on its top and smaller ones round it
    const granite = ['#a39a94', '#8f8a86', '#b09a90', '#97928d'];
    const rock = (x: number, z: number, size: number) => {
      const y = this.ground(p, x, z);
      const ry = rand() * 6;
      boulder(k, pick(rand, granite), { x, y: y + size * 0.3, z, rx: rand() * 0.5, ry, sx: size * (1.15 + rand() * 0.45), sy: size * 0.95, sz: size * 1.05 }, size > 1.2 ? 0.2 : 0);
    };
    rock(0, 0, 3.4 + rand() * 1.4);
    for (let i = 0, n = 3 + Math.floor(rand() * 3); i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand();
      const r = 3.6 + rand() * 2.6;
      rock(Math.cos(a) * r, Math.sin(a) * r, 0.6 + rand() ** 2 * 1.8);
    }
  }

  private lookout(k: Kit, g: Kit, p: Placed) {
    const wood = this.look.wood;
    const y = this.ground(p, 0, 0);
    const H = 14;
    const feet = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a, b] as const));
    const legs = feet.map(([a, b]) => [new THREE.Vector3(a * 3.2, this.ground(p, a * 3.2, b * 3.2) - 0.5, b * 3.2), new THREE.Vector3(a * 1.8, y + H, b * 1.8)]);
    for (const [a, b] of legs) k.tube(BOX, wood, a, b, 0.3);
    // cross-bracing on each face
    for (let i = 0; i < 4; i++) {
      const [a0, a1] = legs[[0, 1, 3, 2][i]];
      const [b0, b1] = legs[[1, 3, 2, 0][i]];
      for (const t of [0.15, 0.55]) {
        const u = t + 0.3;
        k.tube(BOX, wood, a0.clone().lerp(a1, t), b0.clone().lerp(b1, u), 0.14);
        k.tube(BOX, wood, b0.clone().lerp(b1, t), a0.clone().lerp(a1, u), 0.14);
      }
    }
    // flights of steps up through it, turning at a landing on each
    const flights = 4;
    for (let i = 0; i < flights; i++) {
      const [lo, hi] = [y + (H * i) / flights, y + (H * (i + 1)) / flights];
      const s = i % 2 ? -1 : 1;
      const [a, b] = [new THREE.Vector3(-s * 1.3, lo, s * 0.45), new THREE.Vector3(s * 1.2, hi, s * 0.45)];
      for (const e of [-0.42, 0.42]) {
        const side = new THREE.Vector3(0, 0, e);
        k.tube(BOX, '#5a3d2a', a.clone().add(side), b.clone().add(side), 0.12);
        k.tube(BOX, '#6b4a33', a.clone().add(side).setY(lo + 0.95), b.clone().add(side).setY(hi + 0.95), 0.07);
      }
      for (let j = 1; j < 11; j++) k.add(BOX, '#8a6a4a', { x: a.x + ((b.x - a.x) * j) / 11, y: lo + ((hi - lo) * j) / 11, z: s * 0.45, sx: 0.28, sy: 0.06, sz: 0.86 });
      if (i < flights - 1) k.add(BOX, '#8a6a4a', { x: s * 1.55, y: hi - 0.08, sx: 0.8, sy: 0.1, sz: 2 });
    }
    // the cabin, windows all round it, and a walk round that with a railing
    const up = y + H;
    this.floors.set(p, up + 0.24);
    face(k, { of: 'planks', color: '#8a6a4a' }, fitted(new THREE.BoxGeometry(6.4, 0.24, 6.4)), { y: up + 0.12 });
    block(k, '#7a5236', 4.2, 1.05, 4.2, { y: up + 0.24 }, 'planks');
    k.add(BOX, wood, { y: up + 2.35, sx: 4.3, sy: 0.38, sz: 4.3 });
    g.add(BOX, this.window, { y: up + 1.25, sx: 3.95, sy: 1.12, sz: 3.95 });
    for (let i = 0; i < 4; i++) {
      k.push(0, up + 0.24, 0, (i * Math.PI) / 2);
      for (const x of [-2.02, -1, 0, 1, 2.02]) k.add(BOX, Math.abs(x) > 2 ? wood : '#d9cba8', { x, y: 1, z: 2.02, sx: Math.abs(x) > 2 ? 0.24 : 0.09, sy: 1.2, sz: Math.abs(x) > 2 ? 0.24 : 0.09 });
      for (const h of [1.05, 1.62]) k.add(SLAB, '#d9cba8', { y: h, z: 2.05, sx: 4, sy: 0.07, sz: 0.09 });
      for (const h of [0.5, 0.95]) k.add(SLAB, wood, { y: h, z: 3.1, sx: 6.3, sy: 0.08, sz: 0.08 });
      for (let j = 0; j < 5; j++) k.add(BOX, wood, { x: -3.1 + j * 1.55, z: 3.1, sx: 0.1, sy: 1, sz: 0.1 });
      // struts out to the walk's edge
      for (const x of [-1.6, 1.6]) k.tube(BOX, wood, new THREE.Vector3(x, -1.5, 1.9), new THREE.Vector3(x, -0.2, 3), 0.14);
      k.pop();
    }
    k.add(BOX, '#8b939b', { x: 1.6, y: up + 3.3, z: 1.6, sx: 0.07, sy: 3.2, sz: 0.07 });
    k.add(SLAB, '#d9483b', { x: 2.1, y: up + 6.2, z: 1.6, sx: 0.95, sy: 0.55, sz: 0.04 });
    spire(k, { of: 'shake', color: '#5f5048' }, { wide: 5.8, h: 2, sides: 4, y: y + H + 2.7 });
  }

  private cabins(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const L = this.look;
    const spots: [number, number, number][] = [
      [-9, -4, 0.3],
      [9, -6, -0.35],
      [0, -14, 0],
    ];
    spots.forEach(([x, z, ry], i) => {
      const log = pick(rand, ['#8a6040', '#9a6c46', '#7a5236']);
      this.house(k, g, p, x, z, { w: 6 + rand() * 1.5, d: 4.5 + rand(), h: 3, ry, kind: 'cabin', wall: log, roof: L.roofs[i % L.roofs.length], roofH: 3, accent: L.accents[i % L.accents.length], chimney: true, smoke: i === 0 });
    });
    // split logs stacked between posts, under a little roof, and a chopping block with the axe in it
    const wy = this.base(p, 14, 3, 3, 1.4);
    k.push(14, wy, 3, -0.3);
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 7; c++) {
        k.add(CYL8, pick(rand, ['#8a6a4d', '#7a5a40']), { x: -1.32 + c * 0.44, y: 0.22 + r * 0.4, z: -0.55, rx: Math.PI / 2, sx: 0.42, sy: 1.1, sz: 0.42 });
        k.add(CYL8, '#d9b98a', { x: -1.32 + c * 0.44, y: 0.22 + r * 0.4, z: -0.52, rx: Math.PI / 2, sx: 0.32, sy: 1.1, sz: 0.32 });
      }
    for (const x of [-1.65, 1.65]) for (const z of [-0.5, 0.5]) k.add(BOX, L.wood, { x, y: -0.3, z, sx: 0.14, sy: 2.6, sz: 0.14 });
    gable(k, { of: 'shake', color: '#6b5444' }, { w: 3.4, d: 1.3, h: 0.6, y: 2.2, over: 0.2, eaves: 0.25 });
    k.add(CYL8, '#8a6a4d', { x: -2.8, z: 1, sx: 0.8, sy: 0.6, sz: 0.8 });
    k.add(CYL8, '#d9b98a', { x: -2.8, y: 0.6, z: 1, sx: 0.68, sy: 0.03, sz: 0.68 });
    k.add(BOX, '#b9854f', { x: -2.8, y: 0.7, z: 1, rz: 0.7, sx: 0.07, sy: 0.9, sz: 0.07 });
    k.add(BOX, '#aab2b8', { x: -2.84, y: 0.56, z: 1, rz: 0.7, sx: 0.32, sy: 0.18, sz: 0.06 });
    k.pop();
    this.campfire(k, p, 0, 5, rand, grp);
    this.trodden(p, 0, 5, 4.4);
  }

  /** The earth where people sit round a fire, `r` from it, and along their ways from there to these spots. */
  private trodden(p: Placed, x: number, z: number, r: number, to: [x: number, z: number, half: number][] = []) {
    if (this.o.snowy?.(p.y)) return;
    this.bare(p, { rounds: [[x, z, r]], ways: to.map(([lx, lz, half]) => [x, z, lx, lz, half]) }, [x, z, 1.9]);
  }

  /** Earth without grass, and round a fire, if there's one. */
  private bare(p: Placed, { rounds, ways, color = LOOK[this.o.route.land][this.o.dusk ? 'dusk' : 'day'].earth }: Bare, fire?: [x: number, z: number, r: number]) {
    const S = SCALE[p.kind];
    const [c, s] = [Math.cos(p.rot), Math.sin(p.rot)];
    const spot = (lx: number, lz: number) => ({ x: p.x + (lx * c + lz * s) * S, z: p.z + (lz * c - lx * s) * S });
    const disc = ([x, z, r]: readonly [number, number, number]) => ({ ...spot(x, z), r: r * S });
    const worn = { rounds: rounds.map(disc), ways: ways.map(([x0, z0, x1, z1, half]) => ({ from: spot(x0, z0), to: spot(x1, z1), half: half * S })), fire: fire && disc(fire) };
    const mesh = new THREE.Mesh(wornShape(worn, (px, pz) => gridHeightAt(this.o.grid, px, pz), (this.slope ??= slopeOn(this.o.grid))), this.earth.get(color) ?? wornEarth(color));
    this.earth.set(color, mesh.material);
    mesh.receiveShadow = !this.o.low;
    // before anything else that's seen through, such as smoke and pools of light
    mesh.renderOrder = -2;
    this.group.add(mesh);
  }
  private slope?: ReturnType<typeof slopeOn>;
  private earth = new Map<string, THREE.Material>();

  /** One of the places in country/, with its ground worn bare here and there. */
  private country(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group, draw: (o: Yard) => number | void, worn?: Bare) {
    const { dusk, low } = this.o;
    const [art, dry, rounds] = [new Kit(), k.snowy ? new Kit() : k, new Map<Covering, Kit>()];
    const floor = draw({
      ...this.site(k, g, p, rand),
      dusk,
      dry,
      art,
      round(of) {
        if (!rounds.has(of)) rounds.set(of, new Kit());
        return rounds.get(of)!;
      },
      turns: (one, x, y, z, ry, speed) => {
        const m = one.build(this.moving)!;
        m.castShadow = !low;
        m.position.set(x, y, z);
        m.rotation.y = ry;
        grp.add(m);
        this.spinners.push({ obj: moves(m), speed });
      },
      plants: (one, at) => {
        if (low) return;
        const m = new THREE.InstancedMesh(one, (this.leaves ??= eitherSide(new THREE.MeshLambertMaterial({ vertexColors: true }))), at.length);
        at.forEach((to, i) => m.setMatrixAt(i, to));
        m.receiveShadow = true;
        grp.add(nearOnly(m));
      },
    });
    if (typeof floor === 'number') this.floors.set(p, floor);
    if (dry !== k) this.addKits(grp, dry);
    for (const [of, kit] of rounds) {
      const m = kit.build(this.smooth(of))!;
      m.castShadow = !low;
      grp.add(m);
    }
    const signs = art.build((this.sheet ??= painted(this.o.route.land === 'emberwood' ? 'emberwood' : 'rolling', dusk)));
    if (signs) {
      signs.castShadow = false;
      grp.add(signs);
    }
    if (worn) this.bare(p, worn);
  }
  private sheet?: THREE.Material;
  private leaves?: THREE.Material;
  private smoothed = new Map<Covering, THREE.Material>();
  /** a covering for what's round */
  private smooth(of: Covering) {
    const mat = this.smoothed.get(of) ?? cladRound(of);
    this.smoothed.set(of, mat);
    return mat;
  }

  /** a grain elevator with its office, on a yard where trucks turn */
  private elevator(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const { concrete, steel, art } = elevator(this.site(k, g, p, rand), this.o.dusk);
    for (const m of [concrete.build(this.smooth('plaster'))!, steel.build(this.smooth('metal'))!]) {
      m.castShadow = !this.o.low;
      grp.add(m);
    }
    grp.add(art);
    this.house(k, g, p, 13, 9.6, { w: 6.6, d: 4.2, h: 2.9, wall: '#f4efe2', roof: { of: 'metal', color: '#3f7a58' }, accent: '#2f6b4a', roofH: 1.7 });
    this.bare(p, YARD_WORN);
  }

  /** a ring of stones with a flickering fire, and log benches round it */
  private campfire(k: Kit, p: Placed, x: number, z: number, rand: () => number, grp: THREE.Group) {
    const fy = this.ground(p, x, z);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      boulder(k, '#7f7a74', { x: x + Math.cos(a) * 1.3, y: fy, z: z + Math.sin(a) * 1.3, sx: 0.6, sy: 0.45, sz: 0.6 });
    }
    for (let i = 0; i < 3; i++) k.add(BOX, '#4a3324', { x, y: fy + 0.15, z, ry: i, sx: 1.6, sy: 0.25, sz: 0.25 });
    const flame = new Kit();
    flame.add(CONE8, '#ff9a3c', { sx: 1.1, sy: 1.7, sz: 1.1 });
    flame.add(CONE8, '#ffd36b', { sx: 0.6, sy: 1.1, sz: 0.6 });
    if (this.o.dusk) flame.lamp(0, 1, 0, FIRE);
    const f = flame.build(this.glowMat)!;
    f.position.set(x, fy + 0.2, z);
    grp.add(f);
    this.flames.push({ obj: moves(f), phase: rand() * 10 });
    for (const a of LOGS) {
      const [bx, bz] = [x + Math.cos(a) * LOG_OUT_M, z + Math.sin(a) * LOG_OUT_M];
      const [tx, tz] = [-Math.sin(a) * 1.2, Math.cos(a) * 1.2];
      const y = this.ground(p, bx, bz) + 0.3;
      k.tube(CYL8, '#6b4a33', new THREE.Vector3(bx - tx, y, bz - tz), new THREE.Vector3(bx + tx, y, bz + tz), 0.6);
    }
  }

  // ------------------------------------------------------------ more buildings

  /** a cyclists' café: a cottage with a striped awning, tables and parasols on a terrace, and bikes in the rack */
  private cafe(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const L = this.look;
    // on the level of its terrace, which is as high as the ground gets there
    const deck = Math.max(...[-6, 0, 6].flatMap((x) => [1.2, 6].map((z) => this.ground(p, x, z)))) + 0.06;
    const by = deck - 0.3;
    this.floors.set(p, deck);
    this.house(k, g, p, 0, -4, { y: by, w: 10, d: 6, h: 3.6, wall: pick(rand, L.walls), roof: pick(rand, L.roofs), accent: L.accents[1], bare: true, chimney: true, smoke: true });
    const [ca, cb] = this.variant('cafe', [
      ['#c0392b', '#f4efe6'],
      ['#2e7d4f', '#f4efe6'],
      ['#2c6fa8', '#f4efe6'],
      ['#e0a32e', '#6b3a2a'],
    ]);
    // the awning over the front, sloping down toward the road
    k.push(0, by + 3.72, -0.92);
    awning(k, 10.2, 2.3, [ca, cb], 0.32);
    k.pop();
    // tables and parasols on a paved terrace, tubs of flowers at its corners, and lamps strung over it
    block(k, L.stone, 12.4, 2, 5.2, { y: deck - 2.03, z: 3.5 });
    k.cover('flags', fitted(new THREE.PlaneGeometry(12.4, 5.2).rotateX(-Math.PI / 2)), lit({ of: 'flags', color: '#c4b9a5' }), { y: deck, z: 3.5 });
    // steps up to it
    for (let i = 1; i < 14 && deck - i * 0.2 > this.ground(p, 1.6, 6 + i * 0.32) - 0.1; i++) block(k, L.stone, 2.4, 1.2, 0.34, { x: 1.6, y: deck - i * 0.2 - 1.2, z: 5.93 + i * 0.32 });
    for (const x of [-3.8, 0, 3.8]) {
      const turn = (rand() - 0.5) * 0.8;
      k.push(x, deck, 3.7, turn);
      cafeTable(k, rand, [ca, cb]);
      // somebody on most of its chairs, which are at both ends
      for (const s of [-1, 1]) if (x || s > 0) this.seated.push({ x: x + Math.cos(turn) * s * 0.92, z: 3.7 - Math.sin(turn) * s * 0.92, ry: turn - (s * Math.PI) / 2, up: 0.5, floor: true, sits: true });
      k.pop();
    }
    for (const [x, z] of [[-5.7, 5.6], [5.7, 5.6], [-5.7, 1.5], [5.7, 1.5]]) {
      k.add(cyl(8, 0.62), '#8a5f3c', { x, y: deck, z, sx: 0.62, sy: 0.55, sz: 0.62 });
      for (let i = 0; i < 9; i++) k.add(BLOB, i % 2 ? '#4f9440' : pick(rand, BLOOMS), { x: x + Math.cos(i * 0.7) * 0.24, y: deck + 0.62 + (i % 3) * 0.08, z: z + Math.sin(i * 0.7) * 0.24, sx: 0.28, sy: 0.27, sz: 0.28 });
    }
    k.push(-2, deck, 5.7, 0.2);
    chalkboard(k);
    k.pop();
    lampLine(k, g, new THREE.Vector3(-6, deck, 6), new THREE.Vector3(6, deck, 6), 3.1, o_lamp(this.o.dusk), this.o.dusk);
    // bikes in a rack beside it, pointing at the road
    const ry = this.ground(p, 7.9, 3.4);
    k.add(BOX, '#9aa3ab', { x: 7.9, y: ry + 0.65, z: 3.4, sx: 3.6, sy: 0.06, sz: 0.06 });
    for (const s of [-1, 1]) k.add(BOX, '#9aa3ab', { x: 7.9 + s * 1.8, y: ry - 0.2, z: 3.4, sx: 0.06, sy: 0.9, sz: 0.06 });
    for (let i = 0; i < 4; i++) {
      const x = 6.5 + i * 0.95;
      parkedBike(k, x, this.ground(p, x, 3.4), 3.4, Math.PI / 2, pick(rand, BRIGHT));
    }
  }

  /** a little chapel with a bell-cote, a churchyard and a yew */
  private chapel(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const ember = this.o.route.land === 'emberwood';
    const wall = ember ? '#8f877a' : '#ece6d8';
    const roof: Roof = ember ? { of: 'shake', color: '#5f5048' } : SLATE;
    const stone = this.look.stone;
    // the nave runs back from the road, its gable end and door facing it
    this.house(k, g, p, 0, -2, { w: 9, d: 5, h: 4, ry: Math.PI / 2, kind: 'church', wall, roof, roofH: 3.2, door: false });
    const y = this.base(p, 0, -2, 10, 6, Math.PI / 2);
    k.push(0, y + 0.4, 2.52);
    portal(k, 1.3, 2.2, stone);
    k.pop();
    for (const kit of [k, g]) kit.push(0, y + 4.7, 2.54);
    rose(k, { g, window: this.window }, 0.62, shade(stone, 1.15));
    for (const kit of [k, g]) kit.pop();
    // the bell-cote on the gable's peak
    const apex = y + 0.4 + 4 + 3.2;
    for (const s of [-1, 1]) k.add(BOX, wall, { x: s * 0.5, y: apex - 0.5, z: 2.2, sx: 0.32, sy: 2.1, sz: 0.55 });
    k.add(BOX, wall, { y: apex + 1.5, z: 2.2, sx: 1.4, sy: 0.32, sz: 0.65 });
    spire(k, roof, { wide: 1.5, h: 0.9, sides: 4, y: apex + 1.8, z: 2.2 });
    k.add(CONE8, '#c9a13a', { y: apex + 0.55, z: 2.2, sx: 0.6, sy: 0.65, sz: 0.6 });
    k.add(BOX, '#c9a13a', { y: apex + 2.6, z: 2.2, sx: 0.1, sy: 0.9, sz: 0.1 });
    k.add(BOX, '#c9a13a', { y: apex + 3.1, z: 2.2, sx: 0.5, sy: 0.1, sz: 0.1 });
    // gravestones beside it, some leaning
    for (let i = 0; i < 9; i++) {
      const x = 4.6 + (i % 3) * 1.6 + (rand() - 0.5) * 0.4;
      const z = -6 + Math.floor(i / 3) * 2.6;
      const gy = this.ground(p, x, z) - 0.3;
      const col = pick(rand, ['#9a958c', '#8c877f', '#a7a196']);
      const t = { ry: (rand() - 0.5) * 0.3, rz: (rand() - 0.5) * 0.2 };
      const at = (y: number) => ({ x: x - Math.sin(t.rz) * y, y: gy + y, z, ...t });
      if (rand() < 0.3) {
        hewn(k, BOX, col, { ...at(0), sx: 0.18, sy: 1.5, sz: 0.18 });
        hewn(k, BOX, col, { ...at(1.05), sx: 0.7, sy: 0.16, sz: 0.16 });
      } else {
        // some have a round top, the others a square one, and a few a mound of flowers
        const high = 1.15 + rand() * 0.3;
        hewn(k, BOX, col, { ...at(0), sx: 0.75, sy: high, sz: 0.2 }, i % 2 ? 0 : 0.2);
        if (i % 2) hewn(k, ROUND, col, { ...at(high), sx: 0.75, sy: 0.75, sz: 0.2 });
        k.add(SLAB, shade(col, 0.72), { ...at(high - 0.32), z: z + 0.105, sx: 0.42, sy: 0.05, sz: 0.02 });
        k.add(SLAB, shade(col, 0.72), { ...at(high - 0.46), z: z + 0.105, sx: 0.32, sy: 0.05, sz: 0.02 });
        if (i % 3 === 0 && !k.snowy) for (let j = 0; j < 3; j++) k.add(BLOB, ['#e0584f', '#f4f0e4', '#e98bb0'][j], { x: x - 0.2 + j * 0.2, y: gy + 0.42, z: z + 0.35, sx: 0.2, sy: 0.18, sz: 0.2 });
      }
    }
    // a yew, and a low wall with a gate along the front
    const yy = this.ground(p, -4.5, -5.5);
    k.add(CYL8, '#4a3324', { x: -4.5, y: yy - 0.3, z: -5.5, sx: 0.5, sy: 1.6, sz: 0.5 });
    boughs(k, '#2f4a33', CONE8, { x: -4.5, y: yy + 0.8, z: -5.5, sx: 3.4, sy: 5.6, sz: 3.4 });
    this.wall(k, p, [-6, 4.6], [-1, 4.6], 0.9, 0.6, stone);
    this.wall(k, p, [1, 4.6], [8.6, 4.6], 0.9, 0.6, stone);
    this.wall(k, p, [8.6, 4.6], [8.6, -7.6], 0.9, 0.6, stone);
  }

  /** a small observatory on a rise: a white drum, a dome that slowly turns, a telescope out of its slit */
  private observatory(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const y = this.base(p, 0, 0, 8, 8);
    const white = '#eceae4';
    drum(k, white, 8, 8, { y: y - 3 }, 8, 12, 'plaster');
    k.add(CYL12, '#9aa3ab', { y: y + 4.9, sx: 8.4, sy: 0.3, sz: 8.4 });
    k.add(CYL12, this.look.stone, { y: y - 0.4, sx: 8.5, sy: 0.9, sz: 8.5 });
    k.push(0, y + 0.3, 3.85);
    door(k, 1.2, 2.3, '#34567f', this.look.stone);
    k.pop();
    for (const a of [-1.75, -0.85, 0.85, 1.75]) {
      onWall(k, g, Math.sin(a) * 3.94, y + 2.7, Math.cos(a) * 3.94, a, () => pane(k, g, 0.85, 1.15, { window: this.window, head: 'lintel' }));
    }
    // a gallery round it to look out from
    const rail = new THREE.TorusGeometry(0.5, 0.004, 4, 24).rotateX(Math.PI / 2);
    k.add(cyl(24), '#8f979e', { y: y + 4.72, sx: 9.9, sy: 0.18, sz: 9.9 });
    for (const h of [0.55, 1.05]) k.add(rail, '#5d656d', { y: y + 4.9 + h, sx: 9.7, sy: 12, sz: 9.7 });
    for (let i = 0; i < 24; i++) k.add(BOX, '#5d656d', { x: Math.sin((i * Math.PI) / 12) * 4.85, y: y + 4.85, z: Math.cos((i * Math.PI) / 12) * 4.85, sx: 0.06, sy: 1.1, sz: 0.06 });
    for (let i = 0; i < 12; i++) k.add(SLAB, '#b9bfc4', { x: Math.sin((i * Math.PI) / 6 + 0.26) * 4.2, y: y + 4.45, z: Math.cos((i * Math.PI) / 6 + 0.26) * 4.2, ry: (i * Math.PI) / 6 + 0.26, sx: 0.14, sy: 0.55, sz: 0.9 });
    this.house(k, g, p, 6.5, -2.5, { w: 5, d: 4, h: 3, ry: -0.4, kind: 'shed', wall: white, roof: { of: 'asphalt', color: '#5b5f6e' }, roofH: 2 });
    const dome = new Kit();
    // panels, with a seam between each and the next
    dome.add(new THREE.SphereGeometry(0.5, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), (x, _y, z) => (Math.floor((Math.atan2(z, x) / Math.PI) * 6 + 12) % 2 ? '#dfe3e7' : '#cfd5da'), { sx: 8.4, sy: 8.4, sz: 8.4 });
    dome.add(cyl(24), '#8f979e', { y: -0.05, sx: 8.56, sy: 0.34, sz: 8.56 });
    // the slit, over the top and down one side, between the rails its shutters run on
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) / 9) * (Math.PI / 2) * 0.95 - 0.12;
      const [up, out, long] = [Math.cos(a), Math.sin(a), 0.78];
      dome.add(SLAB, '#1f2229', { y: up * 4.17, z: out * 4.17, rx: a, sx: 1.7, sy: 0.12, sz: long });
      for (const s of [-1, 1]) {
        dome.add(SLAB, '#aab2b9', { x: s * 0.95, y: up * 4.2, z: out * 4.2, rx: a, sx: 0.16, sy: 0.3, sz: long });
        dome.add(SLAB, '#e4e8eb', { x: s * 1.5, y: up * 4.1, z: out * 4.1, rx: a, rz: 0, sx: 0.95, sy: 0.2, sz: long });
      }
    }
    // the telescope: its tube, the ring round its mouth, and its glass
    dome.push(0, 1.6, 0.9, 0, 0.72);
    dome.add(CYL12, '#f0efe9', { sx: 1, sy: 3.7, sz: 1 });
    for (const [h, c, w] of [[1.7, '#34567f', 1.08], [3.45, '#3a3d44', 1.16]] as const) dome.add(CYL12, c, { y: h, sx: w, sy: 0.3, sz: w });
    dome.add(CYL12, '#8fc0dc', { y: 3.72, sx: 0.86, sy: 0.05, sz: 0.86 });
    dome.pop();
    const m = dome.build(this.solid)!;
    m.castShadow = !this.o.low;
    m.position.set(0, y + 5, 0);
    m.rotation.y = rand() * 6;
    grp.add(m);
    this.spinners.push({ obj: moves(m), speed: 0.04, y: true });
  }

  /** tents round a campfire, a camper van and a picnic table */
  private campsite(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    this.campfire(k, p, 0, 0, rand, grp);
    const spots: [number, number][] = [
      [-11, -3],
      [-6, -10],
      [3, -12],
      [11, -6],
      [13, 3],
    ];
    spots.forEach(([x, z], i) => {
      const y = this.base(p, x, z, 3.4, 3.4) - 0.05;
      // each tent's door (local +x) faces the fire
      k.push(x, y, z, Math.atan2(z, -x));
      const col = BRIGHT[(i * 3 + Math.floor(rand() * 2)) % BRIGHT.length];
      if (i % 2) domeTent(k, col);
      else ridgeTent(k, col);
      k.pop();
    });
    // to the door of each tent, to the van and to the table
    this.trodden(p, 0, 0, 4.6, [...spots.map(([x, z]): [number, number, number] => [x * (1 - 2.6 / Math.hypot(x, z)), z * (1 - 2.6 / Math.hypot(x, z)), 0.6]), [-7.6, 10.6, 0.7], [6, 7, 1.3]]);
    // a camper van, two-tone
    const vy = this.base(p, -9, 9, 5, 2.4, 0.4);
    const paint = pick(rand, ['#e67e22', '#3aa0a0', '#c0392b', '#7fb3d5']);
    k.push(-9, vy, 9, 0.4);
    g.push(-9, vy, 9, 0.4);
    camperVan(k, g, paint, this.window);
    k.pop();
    g.pop();
    k.push(6, this.ground(p, 6, 7), 7, 0.2);
    picnicTable(k);
    k.pop();
    k.push(-3.6, this.ground(p, -3.6, 4.6), 4.6, 0.7);
    woodpile(k, rng(p.seed + 5));
    k.pop();
    // lamps strung over the fire, and bikes by the tents
    const pole = (x: number, z: number) => new THREE.Vector3(x, this.ground(p, x, z), z);
    lampLine(k, g, pole(-7.5, -4.5), pole(8, -6.5), 3.4, o_lamp(this.o.dusk), this.o.dusk);
    for (const [x, z, ry, c] of [[8.2, 0.4, 0.5, '#d9483b'], [8.6, 1.5, 0.6, '#3d7fb5']] as const) {
      parkedBike(k, x, this.ground(p, x, z), z, ry, c);
    }
  }

  /** a shop that lets snowmobiles, with a few of them out on the trail beside it (ember/snowmobiles.ts) */
  private snowmobiles(k: Kit, g: Kit, p: Placed, rand: () => number, grp: THREE.Group) {
    const { dusk, low, grid } = this.o;
    const clean = new Kit();
    const { floor, smoke } = sledShop({ ...this.site(k, g, p, rand), clean, dusk });
    this.floors.set(p, floor);
    this.emitters.push(smoke);
    this.addKits(grp, clean);
    grp.add(shopBoard(floor, dusk));
    const S = SCALE.snowmobiles;
    const [c, s] = [Math.cos(p.rot), Math.sin(p.rot)];
    const over = (x: number, z: number) => gridHeightAt(grid, x, z);
    const trail = trailRound((x, z) => ({ x: p.x + (x * c + z * s) * S, z: p.z + (z * c - x * s) * S }), over);
    // no heap on the right of it where the way in is
    const near = (at: number) => Math.abs(((((at - trail.wayIn) % trail.long) + trail.long * 1.5) % trail.long) - trail.long / 2);
    const snow = trodden(trail.long, trail.at, over, (at, side) => (side < 0 ? 1 : smooth((near(at) - 2) / 2.5)));
    snow.castShadow = snow.receiveShadow = !low;
    const laps = new Laps(trail, S, { solid: this.moving, glow: this.glowMat }, low);
    this.laps.push(laps);
    this.group.add(snow, laps.group);
  }

  /** an open-sided sawmill: the saw under a roof, stacked logs, planks drying and a smoking sawdust burner */
  private sawmill(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const wood = this.look.wood;
    const bark = '#5e4330';
    const y = this.base(p, 0, -2, 15, 9);
    k.add(BOX, '#8f8a80', { y: y - 2, z: -2, sx: 15, sy: 2.25, sz: 9 });
    this.floors.set(p, y + 0.25);
    for (const x of [-7, -2.33, 2.33, 7]) for (const z of [-6, 2]) k.add(BOX, wood, { x, y, z, sx: 0.4, sy: 5, sz: 0.4 });
    gable(k, { of: 'metal', color: '#8a5a48' }, { w: 14.8, d: 8.6, h: 2.4, y: y + 5, z: -2, trim: wood });
    block(k, '#7a5236', 14.4, 5, 0.25, { y, z: -6.1 }, 'planks');
    g.add(BOX, this.window, { x: -4, y: y + 3.6, z: -5.95, sx: 1.4, sy: 0.6, sz: 0.06 });
    // the saw bench on its rails, a log on the carriage and the blade standing up through it
    for (const z of [-2.45, -1.55]) k.add(BOX, '#6d757c', { y: y + 0.25, z, sx: 13.6, sy: 0.12, sz: 0.1 });
    face(k, { of: 'planks', color: '#8a6a4a' }, fitted(new THREE.BoxGeometry(8, 0.16, 1.3)), { y: y + 0.98, z: -2 });
    for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x, y: y + 0.25, z: -2 + s * 0.5, sx: 0.22, sy: 0.72, sz: 0.22 });
    k.add(CYL8, bark, { x: 4, y: y + 1.4, z: -2, rz: Math.PI / 2, sx: 0.7, sy: 5, sz: 0.7 });
    for (const x of [-1.04, 4.01]) k.add(CYL8, '#d9b98a', { x, y: y + 1.4, z: -2, rz: Math.PI / 2, sx: 0.6, sy: 0.03, sz: 0.6 });
    const teeth = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
    const rim = teeth.getAttribute('position');
    for (let i = 0; i < rim.count; i++) if (Math.hypot(rim.getX(i), rim.getZ(i)) > 0.4 && Math.round((Math.atan2(rim.getZ(i), rim.getX(i)) / Math.PI) * 14) % 2) rim.setXYZ(i, rim.getX(i) * 0.9, rim.getY(i), rim.getZ(i) * 0.9);
    k.add(teeth, '#c4ccd2', { x: -2, y: y + 1.3, z: -2, rx: Math.PI / 2, sx: 1.9, sy: 0.06, sz: 1.9 });
    k.add(CYL8, '#5d656c', { x: -2, y: y + 1.3, z: -2.1, rx: Math.PI / 2, sx: 0.35, sy: 0.2, sz: 0.35 });
    // the engine that drives it, its belt, and the sawdust
    k.add(BOX, '#3f6b52', { x: -5.2, y: y + 0.25, z: -4.4, sx: 1.7, sy: 1.1, sz: 1.1 });
    k.add(CYL8, IRON, { x: -5.6, y: y + 1.35, z: -4.4, sx: 0.18, sy: 1.3, sz: 0.18 });
    k.add(CYL12, IRON, { x: -4.3, y: y + 0.9, z: -3.8, rx: Math.PI / 2, sx: 1, sy: 0.16, sz: 1 });
    for (const up of [0.42, -0.42]) k.tube(BOX, '#4a3a30', new THREE.Vector3(-4.3, y + 0.9 + up, -3.7), new THREE.Vector3(-2, y + 1.3 + up * 0.4, -2.2), 0.07);
    for (const [x, z, s] of [[-2.9, -0.6, 1.7], [-2.1, -0.2, 1.2], [-3.6, -0.1, 1]]) k.add(CONE8, '#dcb980', { x, y: y + 0.22, z, sx: s * 1.4, sy: s * 0.55, sz: s * 1.3 });
    // tools along the back wall
    for (const [x, tall] of [[1, 1.6], [1.5, 1.4], [2, 1.7]]) k.add(BOX, '#b98f5c', { x, y: y + 1.6, z: -5.85, sx: 0.07, sy: tall, sz: 0.07 });
    k.add(SLAB, '#aab2b8', { x: 5, y: y + 2.8, z: -5.86, rz: 0.1, sx: 2.2, sy: 0.3, sz: 0.04 });
    // logs stacked in pyramids, their ends pale, held by stakes
    for (const cx of [-10, 0]) {
      const gy = this.base(p, cx, 6.5, 6, 3.2);
      for (let r = 0; r < 4; r++)
        for (let j = 0; j < 4 - r; j++) {
          const at = { y: gy + 0.4 + r * 0.68, z: 6.5 + (j - (3 - r) / 2) * 0.8, rz: Math.PI / 2 };
          const wide = 0.7 + rand() * 0.1;
          k.add(CYL8, rand() < 0.5 ? bark : '#6b4a33', { ...at, x: cx + 3, sx: wide, sy: 6, sz: wide });
          for (const e of [-3.02, 3.04]) {
            k.add(CYL8, '#d9b98a', { ...at, x: cx + e, sx: wide * 0.88, sy: 0.05, sz: wide * 0.88 });
            k.add(CYL8, '#b98f5c', { ...at, x: cx + e + Math.sign(e) * 0.02, sx: wide * 0.4, sy: 0.05, sz: wide * 0.4 });
          }
        }
      for (const x of [-2, 2]) for (const s of [-1, 1]) k.add(BOX, '#5a3d2a', { x: cx + x, y: gy - 0.4, z: 6.5 + s * 1.85, sx: 0.16, sy: 1.7, sz: 0.16 });
    }
    // planks drying in stacks, with spacers between the layers
    const py = this.base(p, 11, 4, 4, 2);
    for (let l = 0; l < 5; l++) {
      k.add(BOX, l % 2 ? '#c9a777' : '#d9b98a', { x: 11, y: py + l * 0.34, z: 4, sx: 4, sy: 0.26, sz: 1.8 });
      for (const s of [-1.6, 0, 1.6]) k.add(BOX, '#7a5c43', { x: 11 + s, y: py + l * 0.34 + 0.26, z: 4, sx: 0.12, sy: 0.08, sz: 1.9 });
    }
    // the burner, a rusty cone that smokes
    const by = this.ground(p, -12, -6) - 0.5;
    k.add(cyl(10, 0.25), '#8a5a3a', { x: -12, y: by, z: -6, sx: 3.2, sy: 7.5, sz: 3.2 });
    k.add(CYL8, '#5a5550', { x: -12, y: by + 7.5, z: -6, sx: 0.9, sy: 1, sz: 0.9 });
    this.emitters.push(k.point(-12, by + 8.5, -6));
  }

  // ------------------------------------------------------------ fields and roadside

  private sheepField(k: Kit, p: Placed, rand: () => number) {
    const n = 16 + Math.floor(rand() * 10);
    const flock: THREE.Matrix4[] = [];
    const at = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * (p.r - 8);
      const x = Math.cos(a) * rr;
      // toward the road side of the field, where riders see them
      const z = Math.sin(a) * rr * 0.8 + 3;
      const c = Math.cos(p.rot);
      const s = Math.sin(p.rot);
      const wx = p.x + x * c + z * s;
      const wz = p.z - x * s + z * c;
      at.position.set(wx, gridHeightAt(this.o.grid, wx, wz), wz);
      at.rotation.y = rand() * Math.PI * 2;
      at.scale.setScalar(1.3 + rand() * 0.4);
      at.updateMatrixWorld();
      flock.push(at.matrixWorld.clone());
      // now and then a lamb beside her
      if (i % 5) continue;
      at.translateX(1.1).translateZ(0.3);
      at.position.y = gridHeightAt(this.o.grid, at.position.x, at.position.z);
      at.rotation.y += 0.6;
      at.scale.setScalar(0.85);
      at.updateMatrixWorld();
      flock.push(at.matrixWorld.clone());
    }
    this.flock(flock);
    // a wall along the front of the field, as far as there's room behind the one along the road
    const front: THREE.Vector3[] = [];
    for (let x = -p.r; x <= p.r; x += 4) if (this.offRoad(p, x, p.r - 4) > RUN_L + 2) front.push(new THREE.Vector3(x, this.ground(p, x, p.r - 4), p.r - 4));
    front.forEach((at, i) => (i ? fieldWall(k, front[i - 1], at, i * 4) : fieldPillar(k, at, 0)));
    fieldPillar(k, front[front.length - 1], 0);
  }

  /** an animal standing at (x, z), facing ry; now and then a young one */
  private stand(k: Kit, p: Placed, animal: typeof cow, x: number, z: number, b: Omit<Beast, 's'>, rand: () => number) {
    const young = rand() < 0.16;
    k.push(x, this.ground(p, x, z) - 0.06, z, rand() * Math.PI * 2);
    animal(k, { ...b, s: young ? 0.8 : 1.25 + rand() * 0.1, horns: b.horns && !young }, rand);
    k.pop();
  }

  /** a fenced field of cattle, one breed to a field, with a water trough */
  private cows(k: Kit, p: Placed, rand: () => number) {
    const H = 19;
    this.fence(k, p, -H, H, H, H);
    this.fence(k, p, H, H, H, -H);
    this.fence(k, p, H, -H, -H, -H);
    this.fence(k, p, -H, -H, -H, H);
    const ty = this.ground(p, -12, -10);
    k.add(BOX, '#8a8f94', { x: -12, y: ty - 0.3, z: -10, sx: 3.2, sy: 1, sz: 1.1 });
    k.add(BOX, '#4f8fc4', { x: -12, y: ty + 0.62, z: -10, sx: 2.9, sy: 0.06, sz: 0.85 });
    const breed = this.variant<Omit<Beast, 's'>>('cows', [
      { coat: '#8a5a33' },
      { coat: '#f1eee8', dark: '#26221f', patched: true },
      { coat: '#b8642f', horns: true },
      { coat: '#2e2928' },
      { coat: '#a5562f', dark: '#f1eee8', patched: true },
    ]);
    // hay in a ring feeder
    const fy = this.ground(p, 6, -6);
    k.add(CYL12, '#d9b45a', { x: 6, y: fy - 0.2, z: -6, sx: 2.3, sy: 1.2, sz: 2.3 });
    for (let i = 0; i < 10; i++) k.add(BOX, '#8a8f94', { x: 6 + Math.cos(i * 0.628) * 1.4, y: fy - 0.2, z: -6 + Math.sin(i * 0.628) * 1.4, sx: 0.08, sy: 1.3, sz: 0.08 });
    for (const y of [0.55, 1.05]) k.add(new THREE.TorusGeometry(1.4, 0.05, 4, 16).rotateX(Math.PI / 2), '#8a8f94', { x: 6, y: fy + y, z: -6 });
    for (const [x, z] of scatter(rand, 10 + Math.floor(rand() * 4), H - 3, H - 3, 4.5)) {
      if (Math.hypot(x + 12, z + 10) < 3.5 || Math.hypot(x - 6, z + 6) < 3) continue;
      this.stand(k, p, cow, x, z, { ...breed, graze: rand() < 0.6 }, rand);
    }
  }

  /** a paddock of horses behind white rails, with a stable and a couple of jumps */
  private horses(k: Kit, g: Kit, p: Placed, rand: () => number) {
    const H = 15;
    const white = '#f2efe8';
    this.fence(k, p, -H, H, H, H, white, white);
    this.fence(k, p, H, H, H, -H, white, white);
    this.fence(k, p, H, -H, -H, -H, white, white);
    this.fence(k, p, -H, -H, -H, H, white, white);
    this.house(k, g, p, -7, -10, { w: 10, d: 5, h: 3.2, kind: 'shed', wall: '#7a5236', roof: { of: 'metal', color: '#4f6a5a' }, roofH: 2.2, door: false });
    for (const [jx, jz, jr] of [
      [6, -4, 0.3],
      [-3, 6, 1.4],
    ]) {
      k.push(jx, this.ground(p, jx, jz), jz, jr);
      for (const s of [-1, 1]) k.add(BOX, white, { x: s * 1.7, y: -0.3, sx: 0.22, sy: 1.8, sz: 0.22 });
      for (const h of [0.6, 1.15]) for (let i = 0; i < 4; i++) k.add(BOX, i % 2 ? '#ffffff' : '#c0392b', { x: -1.2 + i * 0.8, y: h, sx: 0.8, sy: 0.1, sz: 0.1 });
      k.pop();
    }
    const coats: Omit<Beast, 's'>[] = [
      { coat: '#6b3f22', dark: '#1f1a19' },
      { coat: '#9a5a30', dark: '#7c4524', socks: true },
      { coat: '#cfcac2', dark: '#f2efe8' },
      { coat: '#2e2a2a', dark: '#171414' },
      { coat: '#c08a4c', dark: '#f0e6d2', socks: true },
      { coat: '#f0ebe0', dark: '#7a4a2a', patched: true },
    ];
    for (const [x, z] of scatter(rand, 9, H - 3, H - 3, 5)) {
      if (z < -6 || Math.hypot(x - 6, z + 4) < 3 || Math.hypot(x + 3, z - 6) < 3) continue;
      this.stand(k, p, horse, x, z, { ...pick(rand, coats), graze: rand() < 0.45 }, rand);
    }
  }

  /** deer in a clearing, a stag among them, with a fallen log and a few boulders */
  private deer(k: Kit, p: Placed, rand: () => number) {
    k.add(CYL8, '#5a3d2a', { x: -6, y: this.ground(p, -6, -6) + 0.4, z: -6, ry: 0.5, rz: Math.PI / 2, sx: 0.9, sy: 7, sz: 0.9 });
    for (let i = 0; i < 4; i++) {
      const x = (rand() - 0.5) * 30;
      const z = (rand() - 0.5) * 24;
      const s = 1 + rand() * 1.5;
      boulder(k, '#8a847b', { x, y: this.ground(p, x, z) - 0.05, z, ry: rand() * 3, sx: s * 1.2, sy: s * 0.8, sz: s }, 0.2);
    }
    scatter(rand, 7 + Math.floor(rand() * 4), 15, 13, 3.5).forEach(([x, z], i) =>
      this.stand(k, p, deer, x, z, { coat: pick(rand, ['#9a6a40', '#a8713f', '#8a5f3c']), horns: i === 0 || rand() < 0.15, graze: i > 0 && rand() < 0.5 }, rand),
    );
  }
  /** rows of fruit trees (or one in blossom), and crates of the crop at the front */
  private orchard(k: Kit, p: Placed, rand: () => number) {
    orchard(this.field(k, p, rand), this.variant('orchard', FRUITS));
  }

  private field(k: Kit, p: Placed, rand: () => number) {
    return { k, rand, low: this.o.low, ground: (x: number, z: number) => this.ground(p, x, z) };
  }
  /** a field of flowers in rows running away from the road: tulips in stripes, lavender with beehives, or sunflowers */
  private flowers(k: Kit, p: Placed, rand: () => number) {
    this.variant('flowers', [tulips, lavender, sunflowers])(this.field(k, p, rand));
  }

  /** rows of vines on posts running away from the road, a stone press house and barrels */
  private vineyard(k: Kit, g: Kit, p: Placed, rand: () => number) {
    vines(this.field(k, p, rand));
    this.house(k, g, p, -2, -23, { w: 8, d: 5, h: 3.4, wall: pick(rand, this.look.walls), roof: pick(rand, this.look.roofs), accent: this.look.accents[1] });
    // barrels, fatter in the middle, with iron hoops
    for (let i = 0; i < 3; i++) {
      const x = 4 + i * 1.3;
      k.push(x, this.ground(p, x, -21) - 0.1, -21);
      k.add(cyl(12, 0.58), '#7a4a2a', { sx: 0.95, sy: 0.68, sz: 0.95 });
      k.add(cyl(12, 0.43), '#7a4a2a', { y: 0.68, sx: 1.1, sy: 0.68, sz: 1.1 });
      for (const y of [0.22, 0.98]) k.add(CYL12, '#3b3d42', { y, sx: 1.1, sy: 0.1, sz: 1.1 });
      k.pop();
    }
  }

  /** a field's sheep: most of them grazing, some looking up or lying down */
  private flock(at: THREE.Matrix4[]) {
    const white = this.o.route.land === 'lake';
    const poses: SheepPose[] = ['graze', 'graze', 'up', 'graze', 'lie'];
    for (const pose of new Set(poses)) {
      const mine = at.filter((_, i) => poses[i % poses.length] === pose);
      const k = new Kit();
      sheep(k, pose, white ? '#e3d6c2' : '#2a2526');
      const one = k.build(this.solid)!;
      const mesh = new THREE.InstancedMesh(one.geometry, this.solid, mine.length);
      mine.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.computeBoundingSphere();
      mesh.castShadow = !this.o.low;
      this.group.add(mesh);
    }
  }

  /** stretches of road lined with tall poplars */
  private buildAvenues() {
    const pts: { x: number; y: number; z: number; h: number }[] = [];
    const rand = rng(77);
    for (const { d, l } of avenueSpots(this.o.route)) {
      const v = this.verge(d, l);
      if (!this.o.terrain.clearOfRoad(v.x, v.z, 3.5 + 2.5)) continue;
      pts.push({ x: v.x, y: v.y, z: v.z, h: 11 + rand() * 4 });
    }
    if (!pts.length) return;
    const crown = new THREE.InstancedMesh(downhill(LEAFY.clone(), [POPLAR_R * 2, 13, POPLAR_R * 2]), clad('leaves', false), pts.length);
    const trunk = new THREE.InstancedMesh(CYL8, new THREE.MeshLambertMaterial({ color: '#5a4030' }), pts.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const greens = ['#3d6b35', '#4a7a3a', '#365e30', '#b9a03a'].map((c) => new THREE.Color(c));
    pts.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.y + 1.2 + t.h * 0.5, t.z), q, new THREE.Vector3(POPLAR_R * 2, t.h, POPLAR_R * 2));
      crown.setMatrixAt(i, m);
      crown.setColorAt(i, greens[Math.floor(rand() ** 2 * greens.length)]);
      m.compose(new THREE.Vector3(t.x, t.y - 0.3, t.z), q, new THREE.Vector3(0.4, 3, 0.4));
      trunk.setMatrixAt(i, m);
    });
    for (const m of [crown, trunk]) m.castShadow = !this.o.low;
    this.group.add(crown, trunk);
  }

  /** lanterns up the climbs; crowds and bunting at the start line, tops and finishes */
  private buildRoadside() {
    const r = this.o.route;
    const k = new Kit();
    const g = new Kit();
    const { lanterns, signs = [] } = sceneryOf(r);
    if (lanterns)
      for (const c of segmentsOf(r, 'climb')) {
        let i = 0;
        for (let d = c.startM + 40; d < c.endM - 20; d += 55, i++) {
          if (signs.some((s) => d > s - 34 && d < s + 6)) continue;
          const l = i % 2 ? 5.2 : -5.2;
          // where a path through the snow comes out, it's a little further on
          const at = this.verge(d, l);
          const v = this.o.paths && onPath(this.o.paths, at.x, at.z, 0.6) ? this.verge(d + 4, l) : at;
          k.push(v.x, v.y, v.z, v.ry);
          k.add(BOX, '#2b2e36', { y: -0.3, sx: 0.14, sy: 3.1, sz: 0.14 });
          // local +x points across the road from the right-hand side (see verge), so the arm reaches over the verge
          k.add(BOX, '#2b2e36', { x: Math.sign(l) * 0.35, y: 2.65, sx: 0.8, sy: 0.08, sz: 0.08 });
          k.add(CONE4, '#2b2e36', { x: Math.sign(l) * 0.7, y: 2.62, sx: 0.5, sy: 0.25, sz: 0.5 });
          k.pop();
          g.push(v.x, v.y, v.z, v.ry);
          g.add(BOX, o_lamp(this.o.dusk), { x: Math.sign(l) * 0.7, y: 2.1, sx: 0.32, sy: 0.5, sz: 0.32 });
          if (this.o.dusk) g.lamp(Math.sign(l) * 0.7, 2.35, 0, { color: o_lamp(true), reach: 14, pool: 9, strong: 1.2 });
          g.pop();
        }
      }

    const rand = rng(31);
    const gates = gatesFor(r);
    crowdZones(r).forEach(([a, b], zi) => {
      const people: Fan[] = [];
      // bunting across the road, but not where it would hide a gate from riders coming up to it
      for (let d = a + 6; d < b; d += 14) {
        if (gates.some((g) => d > g.d - 32 && d < g.d + 10)) continue;
        const L = this.verge(d, -4.7);
        const R = this.verge(d, 4.7);
        const p = routeAt(r, d);
        for (const v of [L, R]) {
          k.push(v.x, v.y, v.z, v.ry);
          k.add(BOX, TIMBER, { y: -0.3, sx: 0.16, sy: 6.4, sz: 0.16 });
          k.pop();
        }
        const N = 12;
        let prev: THREE.Vector3 | null = null;
        for (let j = 0; j <= N; j++) {
          const u = j / N;
          const l = -4.7 + 9.4 * u;
          const at = new THREE.Vector3(p.x - p.dz * l, p.y + 5.9 - 0.7 * (1 - (2 * u - 1) ** 2), p.z + p.dx * l);
          if (prev) {
            k.tube(BOX, '#2b2e36', prev, at, 0.03);
            const mid = prev.clone().lerp(at, 0.5);
            k.add(new THREE.ConeGeometry(0.5, 1, 3).rotateX(Math.PI).translate(0, -0.5, 0), PENNANTS[(j + zi) % PENNANTS.length], {
              x: mid.x,
              y: mid.y,
              z: mid.z,
              ry: Math.atan2(p.dx, p.dz),
              sx: 0.62,
              sy: 0.7,
              sz: 0.08,
            });
          }
          prev = at;
        }
      }
      // spectators along both sides, clear of the gates' posts
      for (let d = a; d < b; d += 1.4)
        for (const sgn of [-1, 1]) {
          if (rand() < 0.3) continue;
          const [out, on] = [rand(), d + rand()];
          const edge = this.verge(on, sgn * 5);
          const paved = this.o.terrain.lake?.crowdAt(edge.x, edge.z);
          // in front of the wall, where there is one
          const l = sgn * (paved ? paved.from + out * (paved.to - paved.from) : wallSide(this.o.terrain, d) === sgn ? 4.5 + out * 0.6 : 4.8 + out * 2.2);
          const v = this.verge(on, l);
          if (paved) v.y = routeAt(r, on).y - paved.down;
          const inPost = Math.abs(l) < POST_M + POST_CLEAR_M && gates.some((g) => Math.abs(g.d - on) < POST_CLEAR_M);
          const fan = { p: new THREE.Vector3(v.x, v.y, v.z), ry: towardRoad(v.ry, sgn) + (rand() - 0.5), phase: rand() * 10, tall: TALL_M * (rand() < 0.25 ? 0.62 + rand() * 0.12 : 0.92 + rand() * 0.16), flag: rand() < 0.25 };
          // nobody blocks the way out of a path
          if (!inPost && !(this.o.paths && onPath(this.o.paths, v.x, v.z, -1))) people.push(fan);
        }
      if (people.length) this.gather(people, (a + b) / 2, rand);
    });
    this.addKits(this.group, k, g);
  }

  /** People who are there, with something warm on if there's snow, or swimwear if it's by the beach. */
  private dressed<P extends Pick<Person, 'size' | 'wears' | 'shirt'>>(people: P[], { x, y, z }: { x: number; y: number; z: number }, seed: number) {
    if (this.o.snowy?.(y)) return forSnow(people, seed);
    return this.o.terrain.lake?.isResort(x, z) ? forBeach(people, seed, true) : people;
  }

  /** Stand a crowd of people round the road at distance d. */
  private gather(people: Fan[], d: number, rand: () => number) {
    const shirts = people.map(() => pick(rand, SHIRTS));
    const seed = Math.floor(rand() * 1e6);
    const sizes = people.map((f): Pick<Person, 'size' | 'wears' | 'shirt'> => ({ size: f.tall / TALL_M }));
    const dressed = this.dressed(sizes, people[0].p, seed);
    const weebles = new Weebles(shirts.map((s, i) => dressed[i].shirt ?? s), seed, dressed.map((o) => o.wears));
    // a flag in the hand of some
    const holders = people.filter((p) => p.flag);
    const fk = new Kit();
    const hand = WIDE * TALL_M + 0.06;
    fk.add(BOX, '#3a3a3a', { x: hand, y: 0.5, sx: 0.04, sy: 1.75, sz: 0.04 });
    fk.add(BOX, '#ffffff', { x: hand + 0.4, y: 1.75, sx: 0.8, sy: 0.5, sz: 0.03 });
    const fg = fk.build(this.solid)!.geometry;
    const flags = holders.length ? new THREE.InstancedMesh(fg, this.moving, holders.length) : undefined;
    holders.forEach((_, i) => flags!.setColorAt(i, new THREE.Color(pick(rand, PENNANTS))));
    const crowd = { d, weebles, flags, people, cheering: false };
    this.placeCrowd(crowd, 0);
    flags?.computeBoundingSphere();
    this.crowds.push(crowd);
    this.group.add(weebles.group);
    if (flags) this.group.add(flags);
    if (flags && !this.o.low) fineShadow(flags);
  }

  /** stand a crowd up; while it's cheering, they hop, rock and wave */
  private placeCrowd({ weebles, flags, people, cheering }: Landmarks['crowds'][number], time: number) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    let held = 0;
    people.forEach((f, i) => {
      const hop = cheering ? Math.max(0, Math.sin(time * 7 + f.phase)) * 0.28 : 0;
      // each stands a little askew
      const roll = cheering ? Math.sin(time * 3.5 + f.phase) * 0.22 : Math.sin(f.phase * 9) * 0.05;
      const y = f.p.y + hop - 0.05;
      weebles.place(i, f.p.x, y, f.p.z, { ry: f.ry, tall: f.tall, roll });
      if (!f.flag || !flags) return;
      const wave = cheering ? Math.sin(time * 5 + f.phase) * 0.35 : 0;
      flags.setMatrixAt(held++, m.compose(f.p.clone().setY(y), q.setFromEuler(e.set(0, f.ry, wave, 'YXZ')), one));
    });
    if (flags) flags.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ sky

  private buildBalloons() {
    const r = this.o.route;
    const rand = rng(1234 + r.lengthM);
    planBalloons(r).forEach(({ x, y, z }, i) => {
      const [ca, cb] = BALLOONS[(i + r.land.length) % BALLOONS.length];
      // the envelope: a sphere, narrowed underneath, in vertical stripes
      const env = new THREE.SphereGeometry(1, 16, 10).toNonIndexed();
      const pos = env.getAttribute('position');
      const col = new Float32Array(pos.count * 3);
      const A = new THREE.Color(ca);
      const B = new THREE.Color(cb);
      for (let t = 0; t < pos.count; t += 3) {
        let cx = 0;
        let cz = 0;
        for (let j = 0; j < 3; j++) {
          cx += pos.getX(t + j);
          cz += pos.getZ(t + j);
        }
        const stripe = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 16) % 2 ? A : B;
        for (let j = 0; j < 3; j++) col.set([stripe.r, stripe.g, stripe.b], (t + j) * 3);
      }
      for (let j = 0; j < pos.count; j++) {
        const yy = pos.getY(j);
        const k = yy < 0 ? 1 + yy * 0.62 : 1;
        pos.setXYZ(j, pos.getX(j) * k, yy * 1.15, pos.getZ(j) * k);
      }
      env.setAttribute('color', new THREE.BufferAttribute(col, 3));
      env.deleteAttribute('uv');
      env.computeVertexNormals();
      const R = 11 + rand() * 4;
      // the ropes run up to a ring of the envelope's corners a little above its mouth (every other one is on a diagonal)
      const ring = (Math.PI * 8) / 10;
      const neck = { r: R * Math.sin(ring) * (1 + Math.cos(ring) * 0.62) * Math.SQRT1_2, y: R * Math.cos(ring) * 1.15 };
      const kit = new Kit();
      kit.add(BOX, '#7a5c43', { y: -R * 1.15 - 3.2, sx: 1.6, sy: 1.2, sz: 1.6 });
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        kit.tube(BOX, '#3a3a3a', new THREE.Vector3(a * 0.7, -R * 1.15 - 2.1, b * 0.7), new THREE.Vector3(a * neck.r, neck.y, b * neck.r), 0.09);
      const obj = new THREE.Group();
      const envMesh = new THREE.Mesh(env, this.solid);
      envMesh.scale.setScalar(R);
      obj.add(envMesh);
      this.addKits(obj, kit);
      const burner = new THREE.Mesh(BLOB, asLight(new THREE.MeshBasicMaterial({ color: '#ffb347' })));
      burner.position.y = -R * 1.15 - 1.6;
      burner.scale.set(0.7, 1.2, 0.7);
      obj.add(burner);
      obj.position.set(x, y, z);
      this.group.add(obj);
      this.balloons.push({ obj: moves(obj), base: obj.position.clone(), phase: rand() * 100, burner });
    });
  }

  private buildSmoke() {
    if (!this.emitters.length) return;
    const n = this.emitters.length * PUFFS;
    this.smoke = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshLambertMaterial({ color: this.o.dusk ? '#b9aebf' : '#d8d6d4', flatShading: true, transparent: true, opacity: 0.55, depthWrite: false }),
      n,
    );
    this.smoke.frustumCulled = false;
    this.group.add(this.smoke);
  }

  // ------------------------------------------------------------ per frame

  update(dt: number, time: number, riderD: number) {
    this.clock.value = time;
    for (const s of this.spinners) s.obj.rotation[s.y ? 'y' : 'z'] += dt * s.speed;
    for (const f of this.flames) {
      const t = time * 9 + f.phase;
      f.obj.scale.set(1 + Math.sin(t) * 0.1, 1 + Math.sin(t * 1.7) * 0.22 + Math.sin(t * 0.6) * 0.1, 1 + Math.cos(t) * 0.1);
    }
    for (const b of this.balloons) {
      const t = time * 0.05 + b.phase;
      b.obj.position.set(b.base.x + Math.sin(t) * 25, b.base.y + Math.sin(time * 0.35 + b.phase) * 4, b.base.z + Math.cos(t * 0.8) * 25);
      b.obj.rotation.y = t * 0.6;
      // the burner fires now and then
      b.burner.visible = Math.sin(time * 0.9 + b.phase * 3) > 0.6;
    }

    if (this.smoke) {
      const d = this.dummy;
      d.rotation.set(0, 0, 0);
      this.emitters.forEach((e, ei) => {
        for (let k = 0; k < PUFFS; k++) {
          const u = (time * 0.14 + k / PUFFS + ei * 0.37) % 1;
          d.position.set(e.x + u * 5, e.y + u * 10, e.z + u * 2);
          d.scale.setScalar((0.35 + u * 1.5) * (u > 0.7 ? (1 - u) / 0.3 : 1));
          d.updateMatrix();
          this.smoke!.setMatrixAt(ei * PUFFS + k, d.matrix);
        }
      });
      this.smoke.instanceMatrix.needsUpdate = true;
    }

    const L = this.o.route.lengthM;
    const lap = lapPos(this.o.route, riderD);
    const at = routeAt(this.o.route, riderD);
    for (const f of this.folk) f.update(time, at.x, at.z);
    for (const l of this.laps) l.update(time, at.x, at.z);
    for (const c of this.crowds) {
      const seen = Math.hypot(c.people[0].p.x - at.x, c.people[0].p.z - at.z) < CROWD_SEEN_M;
      c.weebles.group.visible = seen;
      if (c.flags) c.flags.visible = seen;
      const off = Math.abs(lap - ((c.d + L) % L));
      const near = (this.o.route.open ? off : Math.min(off, L - off)) < CHEER_FROM_M;
      // those the rider is close to cheer; nobody else needs moving
      if (!near && !c.cheering) continue;
      c.cheering = near;
      this.placeCrowd(c, time);
    }
  }
}

/** The way to face from beside the road, to look at it. `along` is the way the road goes; `side` is 1 on its right, -1 on its left. */
export const towardRoad = (along: number, side: number) => along + (side * Math.PI) / 2;

/** a crowd starts cheering when the rider is this far along the road from the middle of it (m) */
const CHEER_FROM_M = 220;
/** and is a few dots beyond this, not worth drawing (m) */
const CROWD_SEEN_M = 800;

/** the gap in a farm's front fence, in the farm's own measures */
export const FARM_GATE = { x: 3.2, z: 18, wide: 3.8 };

/** one of the crowd */
interface Fan {
  p: THREE.Vector3;
  ry: number;
  phase: number;
  tall: number;
  flag: boolean;
}

const PUFFS = 6;
/** the round top of a gravestone, 1 m across */
const ROUND = new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2);
/**
 * Buildings are drawn larger than life, to stand up to the stylized trees (5–14 m) and read from the road. The plan's
 * footprints (landmarkPlan.ts RADIUS) allow for it.
 */
export const SCALE: Record<Placed['kind'], number> = {
  farm: 1.35,
  windmill: 1.5,
  village: 1.35,
  pond: 1,
  turbine: 1,
  elevator: 1,
  snowmobiles: 1.25,
  watertower: 1,
  roundbarn: 1,
  farmstand: 1,
  harvester: 1,
  schoolhouse: 1,
  viewpoint: 1,
  sleddogs: 1,
  boulders: 1,
  lookout: 1.3,
  cabins: 1.3,
  sheep: 1,
  cows: 1,
  horses: 1,
  deer: 1,
  orchard: 1,
  flowers: 1,
  vineyard: 1,
  cafe: 1.15,
  chapel: 1.3,
  abbey: 1.3,
  observatory: 1.3,
  campsite: 1.3,
  sawmill: 1.2,
  waterpark: 1,
  airfield: 1,
  faire: 1,
  castle: 1,
  paddock: 1,
  henge: 1,
};
/** the airfield's, for the terminal's door, from the middle of its ground */
const [FIELD_X, FIELD_Z] = [(FIELD.from + FIELD.to) / 2 - TERMINAL.a, (FIELD.near + FIELD.far) / 2 - TERMINAL.l];
/** a spot in front of each kind's door or gate, in its own measures, which way it faces there, and the path from it to the road */
const DOORS: Partial<Record<Placed['kind'], { at: [x: number, z: number, ry?: number]; paving: Paving; round?: number; on?: number; open?: Door['open'] }>> = {
  observatory: { at: [0, 4.9], paving: 'flags' },
  chapel: { at: [0, 4], paving: 'flags' },
  snowmobiles: { at: SHOP_DOOR, paving: 'flags' },
  abbey: { at: [-3.5, 6.4], paving: 'flags' },
  // to the well on the green, and on to the church
  village: { at: [WELL.x, WELL.z + WELL.round], paving: 'cobbles', round: WELL.round, on: 3 },
  windmill: { at: [0, 4.2], paving: 'cobbles' },
  cafe: { at: [1.6, 6.6], paving: 'brick' },
  // into the yard, through the gap in the fence
  farm: { at: [FARM_GATE.x, FARM_GATE.z + 1.5], paving: 'track', on: 10 },
  sawmill: { at: [4.6, 5], paving: 'track' },
  // up to the back of the camper van
  campsite: { at: [-12.3, 10.4, -1], paving: 'track' },
  cabins: { at: [0, 8.8], paving: 'steps' },
  lookout: { at: [0, 4], paving: 'steps' },
  airfield: { at: [FIELD_X, FIELD_Z + 1.4], paving: 'brick' },
  elevator: { at: [YARD.x, YARD.z], paving: 'track' },
  // the road is to the left of most of these, and to the right of the farm stand
  watertower: { at: [-5.4, 9.8, -Math.PI / 2], paving: 'track' },
  roundbarn: { at: [3.4, 9.2, -0.6], paving: 'track' },
  farmstand: { at: [8.4, 4.2, 1.45], paving: 'track' },
  schoolhouse: { at: [SCHOOL.x, SCHOOL.z + 4.8], paving: 'flags' },
  viewpoint: { at: [-7, 8.2, -1.1], paving: 'steps', open: [true, true] },
  sleddogs: { at: [-9.2, 0.6, -Math.PI / 2], paving: 'steps', open: [true, true] },
  faire: { at: [ARCH.a - 3 - (MEADOW.from + MEADOW.to) / 2, (MEADOW.near + MEADOW.far) / 2 - ARCH.l, -Math.PI / 2], paving: 'lane' },
};
/** Just outside a landmark's door, and the way out from it. */
export function doorOf({ kind, x, z, rot }: Placed): Door | null {
  const door = DOORS[kind];
  if (!door) return null;
  const S = SCALE[kind];
  const [lx, lz, ry = 0] = [door.at[0] * S, door.at[1] * S, door.at[2]];
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c, dx: Math.sin(rot + ry), dz: Math.cos(rot + ry), paving: door.paving, round: door.round && door.round * S, on: door.on && door.on * S, open: door.open };
}
/** a blade of reed, flat and pointed, and a lily pad with the notch it has */
const REED = new THREE.ConeGeometry(0.5, 1, 3).translate(0, 0.5, 0);
const LILY = new THREE.CircleGeometry(0.5, 9, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2);

/** a duck on the water at y; a drake has a green head */
function duck(k: Kit, x: number, y: number, z: number, ry: number, drake: boolean) {
  k.push(x, y, z, ry);
  const coat = drake ? '#b9b2a6' : '#8a6a48';
  k.add(BLOB, coat, { y: 0.1, sx: 0.42, sy: 0.34, sz: 0.78 });
  k.add(CONE4, shade(coat, 0.8), { y: 0.16, z: -0.32, rx: -1.1, sx: 0.2, sy: 0.3, sz: 0.1 });
  k.add(BLOB, drake ? '#2f6b45' : '#7a5c3e', { y: 0.44, z: 0.32, sx: 0.24, sy: 0.27, sz: 0.27 });
  k.add(CYL8, drake ? '#f1ede2' : coat, { y: 0.2, z: 0.29, sx: 0.17, sy: 0.16, sz: 0.17 });
  k.add(BOX, '#e0a32e', { y: 0.39, z: 0.48, sx: 0.12, sy: 0.05, sz: 0.17 });
  k.pop();
}

const IRON = '#2b2e36';
const o_lamp = (dusk: boolean) => (dusk ? '#ffc66b' : '#ffe6a8');
