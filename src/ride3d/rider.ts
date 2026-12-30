/**
 * The low-poly rider and bike, wearing whatever their look says (game/look.ts). Legs pedal with two-bone IK at the
 * rider's cadence; wheels spin with road speed.
 *
 * x runs across the bike (the rider's right is −x, where the chain is), y up and z forwards.
 */
import * as THREE from 'three/webgpu';
import { GLOWS, type Gear, type Look, type Self } from '../game/look';
import { bikeGeometry, CRANK_R, RAISE_M, TIRE_R, type BikeGeometry } from './bikeGeometry';
import { BRAKES, buildBrakes, rotor, rotorR } from './brakes';
import { DRESS, drift, framePaint, jerseyCloth, lightDisc, oilSlick, projectFrame, shiny, skyCloth, tapeOf, type Cloth } from './finishes';
import { headShape } from './head';
import { asLight } from './lights';
import { Batch, limb, loft, placeLimb, v, type Ring, fuse } from './riderParts';
import { Trail } from './trail';

const X = v(1, 0, 0);
/** the outside of a tire, with a little room round it */
const CLEAR_R = TIRE_R + 0.012;
const THIGH = 0.425;
const SHIN = 0.405;
/** the ankle from the pedal axle, with the foot level: the ball of the foot is over the pedal */
const ANKLE = v(0, 0.085, -0.115);

/** how wide the glow is */
const GLOW_M = 2.2;
/** leaning over, they hold their head this much of the way back up, to keep their eyes level */
const LEVEL = 0.55;

/** A radial glow: bright in the middle, gone at the edge, so the aura has no visible rim. */
function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One wing, spreading toward +x from its root: a curved leading edge and a scalloped, feathered trailing edge. */
function wingGeometry(root: string, tip?: string) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.25, 0.32, 0.72, 0.36);
  // feather tips along the trailing edge, back toward the root
  const tips = [
    [0.66, 0.16],
    [0.56, 0.2],
    [0.48, 0.04],
    [0.38, 0.09],
    [0.3, -0.06],
    [0.2, -0.01],
    [0.12, -0.12],
  ];
  for (let i = 0; i < tips.length; i += 2) {
    const [x, y] = tips[i];
    const [nx, ny] = tips[i + 1] ?? [0.04, -0.04];
    s.lineTo(x, y);
    s.quadraticCurveTo((x + nx) / 2 + 0.03, (y + ny) / 2 + 0.06, nx, ny);
  }
  s.lineTo(0, 0);
  const g = new THREE.ShapeGeometry(s, 4);
  if (tip) {
    // from the color of the wing at the root to this one at the tips
    const at = g.getAttribute('position');
    const c = new THREE.Color();
    const to = new THREE.Color(tip);
    const colors = Array.from({ length: at.count }, (_, i) => c.set(root).lerp(to, Math.min(1, at.getX(i) / 0.62)).toArray()).flat();
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  return g;
}

/** a ring round the wheel's axle (x) with this cross-section: [radius, half its width], from the rim inwards */
function hoop(profile: [number, number][], from = 0, arc = Math.PI * 2, seg = 36) {
  const side = profile.map(([r, w]) => new THREE.Vector2(r, w));
  const back = profile.map(([r, w]) => new THREE.Vector2(r, -w)).reverse();
  return new THREE.LatheGeometry([...back, ...side], Math.max(2, Math.round((seg * arc) / (Math.PI * 2))), from, arc).rotateZ(-Math.PI / 2);
}

/** Lay one picture over a whole wheel, as seen from the side. */
function fromSide(wheel: THREE.BufferGeometry) {
  const [at, uv] = [wheel.getAttribute('position'), wheel.getAttribute('uv')];
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getZ(i) * 0.75, 0.5 + at.getY(i) * 1.5);
  return wheel;
}

const LENS: Record<Exclude<Gear['glasses'], 'none'>, () => THREE.Material> = {
  shades: () => new THREE.MeshLambertMaterial({ color: '#15161a', flatShading: true }),
  mirror: () => shiny('#27304a', 'oil', 0.7),
  amber: () => new THREE.MeshLambertMaterial({ color: '#ff9d2e', emissive: '#5a2a00', flatShading: true }),
};

/** what each pair of wings is made of, and the color they turn to toward the tips */
const WINGS: Record<Exclude<Gear['wings'], 'off'>, { color: string; emissive: string; tip?: string }> = {
  on: { color: '#fff6e0', emissive: '#8a6a2a' },
  raven: { color: '#39405a', emissive: '#12172b', tip: '#8f9fe0' },
  gold: { color: '#ffcf4d', emissive: '#7a5200' },
  aurora: { color: '#7dffc4', emissive: '#2a8a86', tip: '#9a5cff' },
  immortal: { color: '#fffdf4', emissive: '#b09a5c', tip: '#ffc93d' },
  ice: { color: '#d8f3ff', emissive: '#1f6f9c', tip: '#58b8ee' },
  phoenix: { color: '#ffd95a', emissive: '#a02a00', tip: '#ff3a1a' },
};
const SPARKS: Record<Exclude<Gear['sparkles'], 'off'>, string[]> = {
  on: ['#fffde7'],
  frost: ['#e8f8ff', '#8fdcff'],
  rainbow: ['#ff6b6b', '#ffb84d', '#fff06b', '#6be38a', '#6bb8ff', '#c08bff'],
};
/** socks with more than a band at the top: the cloth, and their rings from there down */
const SOCKS: Record<string, { color: string; rings: (kit: string) => string[] }> = {
  hoops: { color: '#f5f6f8', rings: (kit) => [kit, kit, kit] },
  rainbow: { color: '#f5f6f8', rings: () => ['#ff5a5a', '#ffb84d', '#ffe95a', '#5ad17a', '#4da3ff'] },
  century: { color: '#1b1c22', rings: () => ['gold', '#f5f6f8', 'gold'] },
};

interface Leg {
  thigh: THREE.Object3D;
  shin: THREE.Object3D;
  foot: THREE.Object3D;
  side: number;
}

export class RiderModel {
  /** its middle is on the road, under the bike */
  readonly group = new THREE.Group();
  /** the bike and rider, up on their tires */
  private raised = new THREE.Group();
  private crank = 0;
  private wheelSpin = 0;
  private legs: Leg[] = [];
  private wheels: THREE.Group[] = [];
  private crankset = new THREE.Group();
  private torso = new THREE.Group();
  /** turns at the neck */
  private head = new THREE.Group();
  private glow: THREE.Sprite | null = null;
  private wings: THREE.Group[] = [];
  private sparkles: THREE.Group | null = null;
  private trail?: Trail;
  /** pictures that move along (see drift) */
  private skies: THREE.Material[] = [];
  /** the glow runs through these hues: the middle, and how far either side */
  private hues?: [number, number];
  private time = 0;
  private bike: BikeGeometry;

  /** `plain` leaves out the glow, wings, sparkles and trail (for the ghost and the pacer) */
  constructor(chosen: Look, plain = false) {
    // a design with its own colors has them on the helmet, rims and bottles too
    const look = { ...chosen, kit: DRESS[chosen.design] ?? chosen.kit };
    const tt = look.frame === 'tt' || look.frame === 'track';
    const suit = look.design === 'suit';
    // one material for each color, so parts that share a color are drawn together
    const kept = (flatShading: boolean) => {
      const mats = new Map<string, THREE.MeshLambertMaterial>();
      return (color: string) => {
        const m = mats.get(color) ?? new THREE.MeshLambertMaterial({ color, flatShading });
        mats.set(color, m);
        return m;
      };
    };
    const paint = kept(true);
    // the rider and all they wear are smooth, unlike what they ride
    const fabric = kept(false);
    const tone = (k: number) => `#${new THREE.Color(look.kit).multiplyScalar(k).getHexString()}`;
    const kit = paint(look.kit);
    // wheels are black, a shade lighter than their tires, and their labels are in the kit's color, or whichever shows on them
    const carbon = paint('#292b32');
    const onBlack = (color: string) => new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.2;
    const seam = fabric(tone(0.74));
    const shorts = fabric('#1d1f26');
    const skin = fabric(look.skin);
    const black = paint('#15161a');
    const metal = paint('#8d939c');
    const white = paint('#f5f6f8');
    const light = new THREE.MeshLambertMaterial({ color: '#ff3b30', emissive: '#d01810', flatShading: true });
    const golden = (flatShading: boolean) => new THREE.MeshLambertMaterial({ color: '#ffd54f', emissive: '#4a3600', flatShading });
    const [gold, goldCloth] = [golden(true), golden(false)];
    const frame = framePaint(chosen);
    const trim = look.accent === 'gold' ? gold : paint(look.accent);
    const [knit, second] = [fabric(look.kit), look.accent === 'gold' ? goldCloth : fabric(look.accent)];
    const cloth = jerseyCloth(chosen, knit, second);
    const shoes = look.shoes === 'gold' ? gold : paint(look.shoes);
    const label = onBlack(look.kit) ? kit : look.accent === 'gold' || onBlack(look.accent) ? trim : white;
    const chain = look.chain === 'gold' ? gold : look.chain === 'oil' ? oilSlick() : look.chain === 'silver' ? paint('#c3cad3') : black;

    this.bike = bikeGeometry(look.frame);
    const { hips, shoulder } = this.bike;
    this.raised.position.y = RAISE_M;
    this.group.add(this.raised);

    this.buildWheel('rear', look, look.rearDisc === 'on', { kit, carbon, label, gold, black, metal, white, trim });
    this.buildWheel('front', look, look.frontDisc === 'on', { kit, carbon, label, gold, black, metal, white, trim });
    this.buildBike({ shape: look.frame, frame, black, metal, white, light, kit, chain, tape: tapeOf(look.tape, paint, gold), ring: look.paint === 'gold' || look.paint === 'ivory' || chain === gold ? gold : black });
    this.raised.add(this.torso);
    this.buildBody(hips, shoulder, { tt, cloth, kit: knit, seam, shorts: suit ? knit : shorts, skin, black: fabric('#15161a'), trim: second, look });
    this.buildHead(shoulder.clone().add(v(0, 0.145, 0.115)), { look, kit: knit, skin, hair: fabric(look.hair), black: fabric('#15161a'), white: fabric('#f5f6f8'), gold: goldCloth, trim: second });

    for (const side of [-1, 1]) {
      const thigh = new THREE.Group();
      const shin = new THREE.Group();
      const foot = new THREE.Group();
      // bib shorts to above the knee, with a gripper at the hem
      new Batch()
        .add(suit ? knit : shorts, limb([[-0.06, 0.05], [0, 0.074], [0.2, 0.079, 0.006], [0.5, 0.071, 0.006], [0.74, 0.06]], 14))
        .add(look.design === 'polka' || suit ? second : knit, limb([[0.69, 0.0635], [0.74, 0.0615]], 14))
        .add(skin, limb([[0.72, 0.056], [0.9, 0.05], [1, 0.05, -0.004], [1.07, 0.034]], 10))
        .build(thigh);
      const lower = new Batch()
        .add(skin, limb([[-0.04, 0.036], [0.04, 0.047], [0.2, 0.053, 0.012], [0.34, 0.053, 0.016], [0.52, 0.043, 0.01], [0.74, 0.032, 0.002]], 10))
        .add(fabric(SOCKS[look.socks]?.color ?? look.socks), limb([[0.66, 0.0375, 0.004], [0.8, 0.034, 0.001], [1, 0.034]], 10));
      // the second color, or the first where it wouldn't show
      const rings = SOCKS[look.socks]?.rings(look.kit) ?? [look.accent === look.socks ? look.kit : look.accent];
      // from under the knee down to the shoe
      rings.forEach((c, i) => lower.add(c === 'gold' ? goldCloth : fabric(c), limb([[0.69 + i * 0.06, 0.0385 - i * 0.0009, 0.004 - i * 0.0008], [0.725 + i * 0.06, 0.0377 - i * 0.0009, 0.003 - i * 0.0006]], 10)));
      lower.build(shin);
      this.buildShoe(foot, { side, shoe: shoes, black, metal, trim: look.accent === look.shoes ? kit : trim });
      this.raised.add(thigh, shin, foot);
      this.legs.push({ thigh, shin, foot, side });
    }

    // a soft halo that fades out at its edge
    if (look.glow !== 'off' && !plain) {
      this.hues = ({ rainbow: [0.5, 0.5], aurora: [0.56, 0.18] } as Record<string, [number, number]>)[look.glow];
      this.glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: haloTexture(), color: GLOWS[look.glow], transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      this.glow.scale.setScalar(GLOW_M);
      // clear of the road, which would cut it off in a straight line
      this.glow.position.set(0, 1.08, 0);
      this.raised.add(this.glow);
    }

    // feathered wings on the back, gently beating
    if (look.wings !== 'off' && !plain) {
      const { tip, color, emissive } = WINGS[look.wings];
      const wingMat = new THREE.MeshLambertMaterial({ color: tip ? '#ffffff' : color, emissive, vertexColors: !!tip, side: THREE.DoubleSide, flatShading: true });
      const root = shoulder.clone().lerp(hips, 0.3).add(v(0, 0.02, -0.12));
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.copy(root).add(v(side * 0.08, 0, 0));
        const wing = new THREE.Mesh(wingGeometry(color, tip), wingMat);
        wing.scale.set(side * 1.25, 1.25, 1.25);
        // swept back and up, angled with the rider's lean
        wing.rotation.x = tt ? -0.9 : -0.55;
        pivot.add(wing);
        pivot.userData.side = side;
        this.torso.add(pivot);
        this.wings.push(pivot);
      }
    }
    // sparkles drifting around
    if (look.sparkles !== 'off' && !plain) {
      this.sparkles = new THREE.Group();
      const sparks = SPARKS[look.sparkles].map((color) => asLight(new THREE.MeshBasicMaterial({ color, fog: false })));
      const geo = new THREE.OctahedronGeometry(0.035);
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(geo, sparks[i % sparks.length]);
        const a = (i / 18) * Math.PI * 2;
        m.userData = { a, r: 0.75 + (i % 3) * 0.22, y: 0.35 + ((i * 7) % 11) / 8, phase: i * 1.7 };
        this.sparkles.add(m);
      }
      this.raised.add(this.sparkles);
    }
    if (look.trail !== 'off' && !plain) {
      this.trail = new Trail(look.trail);
      this.raised.add(this.trail.group);
    }
    if (!plain) fuse(this.group);
    const skies = new Set<THREE.Material>();
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.userData.drift) skies.add(m);
    });
    this.skies = [...skies];
    this.update(0, 0, 0);
  }

  /** Less of the trail, for low graphics. */
  calm() {
    this.trail?.calm();
  }

  private buildWheel(end: 'front' | 'rear', { wheels: kind, tanWalls, frame }: Gear, disc: boolean, m: Record<'kit' | 'carbon' | 'label' | 'gold' | 'black' | 'metal' | 'white' | 'trim', THREE.Material>) {
    const golden = kind === 'deepGold' || kind === 'bladesGold';
    const blades = kind === 'five' ? 5 : kind === 'blades' || kind === 'bladesGold' ? 3 : 0;
    // the cobbles bike rolls on wide tires, whatever its wheels: they reach further in, so the rims are smaller
    const wide = frame === 'cobbles';
    const lip = wide ? 0.3 : 0.32;
    const deep = kind !== 'box';
    const rim = golden ? m.gold : kind === 'deepAccent' ? m.trim : kind === 'oil' ? oilSlick() : kind === 'aurora' ? skyCloth('aurora', disc ? 0 : 0.06) : kind === 'galaxy' ? skyCloth('night', 0) : kind === 'light' ? m.gold : kind === 'bolt' ? m.black : disc && kind === 'box' ? m.metal : m.carbon;
    const flash = golden || kind === 'light' || kind === 'aurora' || kind === 'galaxy' ? m.white : kind === 'deepAccent' ? m.kit : kind === 'bolt' ? m.gold : disc && kind === 'box' ? m.trim : m.label;
    const b = new Batch();
    // as high on wide tires as on narrow ones
    b.add(m.black, wide ? new THREE.TorusGeometry(0.325, 0.032, 9, 40).rotateY(Math.PI / 2) : new THREE.TorusGeometry(0.335, 0.022, 8, 40).rotateY(Math.PI / 2));
    b.tube(m.metal, v(-0.055, 0, 0), v(0.055, 0, 0), 0.012);
    if (tanWalls === 'on') {
      const wall: [number, number][] = wide ? [[0.342, 0.0298], [0.334, 0.0332], [0.322, 0.0345], [0.31, 0.0315], [0.3, 0.025], [0.293, 0.013]] : [[0.337, 0.0205], [0.315, 0.0185]];
      b.add(new THREE.MeshLambertMaterial({ color: '#c79a62', flatShading: true }), hoop(wall, 0, Math.PI * 2, 40));
    }
    if (kind === 'light') for (const x of disc ? [-0.026, 0.026] : [-0.006, 0.006]) b.add(lightDisc(), new THREE.CircleGeometry(0.25, 36).rotateY(Math.PI / 2).translate(x, 0, 0));
    // six zigzag bolts of lightning, from the hub to the rim: `x` is how far off the middle they are at a radius
    const bolts = (x: (r: number) => number) => {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const at = (r: number, off: number) => v(x(r), Math.cos(a) * r - Math.sin(a) * off, Math.sin(a) * r + Math.cos(a) * off);
        const zig = [at(0.02, 0), at(0.12, 0.028), at(0.13, -0.024), at(0.255, 0)];
        for (let k = 0; k < 3; k++) b.tube(m.gold, zig[k], zig[k + 1], 0.0085, { end: 0.0085, seg: 5 });
      }
    };
    if (disc) {
      const side = hoop([[lip, 0.013], [0, 0.024]]);
      const sky = kind === 'galaxy' || kind === 'aurora';
      b.add(rim, sky ? fromSide(side) : side);
      if (kind === 'bolt') {
        for (const x of [-1, 1]) bolts((r) => x * (0.027 - r * 0.034));
      } else if (!sky) {
        // flashes of trim, so you can see it turn: as many as the wheel has blades
        const n = blades || 2;
        for (let i = 0; i < n; i++) b.add(flash, hoop([[0.255, 0.0175], [0.215, 0.0193]], (i * Math.PI * 2) / n, 2.7 / n));
      }
    } else {
      // box-section rims, or deep ones
      const edge = hoop(deep ? [[lip, 0.013], [lip - 0.048, 0.016], [lip - 0.075, 0.004]] : [[lip, 0.013], [lip - 0.023, 0.011]]);
      b.add(deep ? rim : m.metal, kind === 'galaxy' ? fromSide(edge) : edge);
      if (deep) for (let i = 0; i < 2; i++) b.add(flash, hoop([[lip - 0.017, 0.0155], [lip - 0.042, 0.0175]], i * Math.PI, 0.8));
      if (blades) {
        // broad blades
        const slim = blades > 3 ? 0.62 : 1;
        for (let i = 0; i < blades; i++) {
          const a = (i * Math.PI * 2) / blades;
          const dir = v(0, Math.cos(a), Math.sin(a));
          const across = v(0, -Math.sin(a), Math.cos(a));
          b.add(m.white, loft([[0.01, 0.04], [0.1, 0.026], [0.2, 0.022], [0.262, 0.04]].map(([r, w]): Ring => ({ c: dir.clone().multiplyScalar(r), a: v(0.012, 0, 0), b: across.clone().multiplyScalar(w * slim) })), { seg: 6 }));
        }
      } else if (kind === 'bolt') {
        bolts(() => 0);
      } else {
        const n = deep ? 12 : 18;
        for (let i = 0; i < n; i++) {
          const a = (i * Math.PI * 2) / n;
          const x = i % 2 ? 0.032 : -0.032;
          const lean = a + (i % 4 < 2 ? 0.35 : -0.35);
          b.tube(deep ? m.white : m.metal, v(x, Math.cos(lean) * 0.022, Math.sin(lean) * 0.022), v(0, Math.cos(a) * 0.3, Math.sin(a) * 0.3), deep ? 0.0032 : 0.0026, { seg: 4 });
        }
        for (const x of [-0.032, 0.032]) b.tube(m.metal, v(x - 0.003, 0, 0), v(x + 0.003, 0, 0), 0.025, { seg: 10 });
      }
    }
    // the sprockets, on the right
    if (end === 'rear') for (let i = 0; i < 4; i++) b.tube(m.metal, v(-0.036 - i * 0.005, 0, 0), v(-0.039 - i * 0.005, 0, 0), 0.052 - i * 0.008, { seg: 14 });
    if (BRAKES[frame] === 'disc') rotor(b, rotorR(end, frame), m);
    const w = new THREE.Group();
    b.build(w);
    w.position.copy(this.bike[end]);
    this.raised.add(w);
    this.wheels.push(w);
  }

  private buildBike(m: { shape: Gear['frame'] } & Record<'frame' | 'black' | 'metal' | 'white' | 'light' | 'kit' | 'chain' | 'tape' | 'ring', THREE.Material>) {
    const { shape, frame, black, metal, chain } = m;
    const { bb, rear, front, post, saddleY, forward, seat, headAt, headTop, headLow, downTop, bars } = this.bike;
    const track = shape === 'track';
    const steel = shape === 'steel';
    const tt = shape === 'tt' || track;
    const blade = tt || shape === 'aero';
    const thin = steel ? 0.8 : shape === 'climb' ? 0.84 : shape === 'cobbles' ? 1.16 : 1;
    const b = new Batch();
    /** a deep blade of a tube, cut away where it would come too close to a wheel */
    const carve = (from: THREE.Vector3, to: THREE.Vector3, deep: number, axle: THREE.Vector3) => {
      const along = to.clone().sub(from).normalize();
      const n = v(0, -along.z, along.y);
      if (n.dot(axle.clone().sub(from)) < 0) n.negate();
      const rings = Array.from({ length: 15 }, (_, i): Ring => {
        const c = from.clone().lerp(to, i / 14);
        const near = Math.min(deep, c.distanceTo(axle) - CLEAR_R);
        const far = Math.max(deep, 0.036 - near);
        return { c: c.addScaledVector(n, (near - far) / 2), a: v(0.0165, 0, 0), b: n.clone().multiplyScalar((near + far) / 2) };
      });
      b.add(frame, loft(rings, { seg: 10 }));
    };
    if (blade) {
      // with the rear wheel tucked in, the seat tube follows it round
      carve(bb, seat, 0.04, rear);
      carve(bb, downTop, 0.036, front);
    } else {
      b.tube(frame, bb, seat, 0.021 * thin);
      b.tube(frame, bb, downTop, 0.024 * thin, { end: 0.022 * thin });
    }
    // aero bikes' top tubes drop to a low joint, with a long blade of a seatpost above it
    b.tube(frame, seat.clone().add(v(0, -0.01, 0)), headAt(headTop.y - (blade ? 0.028 : 0.02)), 0.018 * thin, { end: 0.021 * thin, aero: blade ? 1.5 : 1 });
    b.tube(frame, headLow, headTop, 0.029, { end: 0.026, seg: 10, aero: blade ? 1.4 : 1 });
    b.tube(frame, bb.clone().add(v(-0.045, 0, 0)), bb.clone().add(v(0.045, 0, 0)), 0.03, { seg: 10 });
    b.tube(frame, headLow.clone().add(v(-0.045, -0.012, 0.004)), headLow.clone().add(v(0.045, -0.012, 0.004)), 0.017);
    for (const x of [-1, 1]) {
      // the stays and the fork run either side of the wheels
      const [chainstay, seatstay, fork] = [this.bike.chainstay(x), this.bike.seatstay(x), this.bike.fork(x)];
      b.tube(frame, chainstay[0], chainstay[1], 0.012 * thin, { end: 0.009 * thin, aero: blade ? 1.6 : 1 });
      b.tube(frame, seatstay[0], seatstay[1], 0.01 * thin, { end: 0.008 * thin, aero: blade ? 1.6 : 1 });
      if (blade) {
        // a deep blade, tapering toward the axle
        const steps = [0, 0.15, 0.4, 0.65, 0.85, 1];
        const line = new THREE.CatmullRomCurve3(fork, false, 'catmullrom', 0.35);
        const deep = [0.036, 0.04, 0.036, 0.028, 0.02, 0.013];
        b.add(frame, loft(steps.map((t, i): Ring => ({ c: line.getPoint(t), a: v(0.0095, 0, 0), b: v(0, 0, deep[i]) })), { seg: 10 }));
      } else b.bend(frame, fork, 0.012, 8);
    }
    // seatpost, saddle on its rails, and a red light
    b.tube(black, seat, post, 0.014, { aero: blade ? 2.3 : 1 });
    b.box(metal, v(0, saddleY - 0.028, -0.22 + forward), 0.05, 0.012, 0.14);
    b.add(
      black,
      loft(
        ([[-0.36, 0.045, 0.012], [-0.345, 0.072, 0.02], [-0.29, 0.076, 0.024], [-0.22, 0.046, 0.024], [-0.12, 0.022, 0.02], [-0.075, 0.012, 0.012]] as const).map(([z, w, h]) => ({ c: v(0, saddleY, z + forward), a: v(w, 0, 0), b: v(0, h, 0) })),
        { seg: 10 },
      ),
    );
    b.box(m.light, v(0, saddleY - 0.06, -0.25 + forward), 0.032, 0.046, 0.02, 0.25);

    // the TT bike's bars are lower and farther forward
    const stemEnd = tt ? v(0, 0.838, 0.475).add(bars) : v(0, 0.9, 0.455).add(bars);
    const cap = headAt(headTop.y + 0.035);
    const chrome = steel ? shiny('#dfe6ee', 'metal', 0.92) : black;
    buildBrakes(b, shape, this.bike, blade, { frame, black, metal, chrome });
    b.tube(chrome, headTop, cap, steel ? 0.014 : 0.021, { seg: 10 });
    b.tube(chrome, cap.clone().add(v(0, -0.01, 0)), stemEnd, steel ? 0.012 : 0.016);
    if (steel) {
      // chrome lugs where the tubes meet, and chrome ends to the fork and stays
      const lug = (from: THREE.Vector3, to: THREE.Vector3, len: number, r: number, end = r) => b.tube(chrome, from, from.clone().addScaledVector(to.clone().sub(from).normalize(), len), r, { end });
      const top = headAt(headTop.y - 0.02);
      lug(seat, bb, 0.065, 0.0215);
      lug(seat.clone().add(v(0, -0.01, 0)), top, 0.06, 0.018);
      lug(top, seat, 0.07, 0.0205);
      lug(downTop, bb, 0.075, 0.0215);
      lug(bb, downTop, 0.085, 0.0232);
      lug(bb, seat, 0.075, 0.021);
      for (const [a, z] of [[headLow, headTop], [headTop, headLow]]) lug(a, z, 0.02, 0.032);
      for (const x of [-1, 1]) {
        const [, knee, tip] = this.bike.fork(x);
        lug(tip, knee, 0.11, 0.0135);
        const [from, end] = this.bike.chainstay(x);
        lug(end, from, 0.1, 0.0105);
      }
    }
    if (tt) {
      // a flat base bar with horns, and extensions with pads for the forearms
      b.bend(m.tape, [v(-0.215, 0.823, 0.59), v(-0.205, 0.823, 0.5), v(0, 0.838, 0.47), v(0.205, 0.823, 0.5), v(0.215, 0.823, 0.59)].map((p) => p.add(bars)), 0.013, 18);
      for (const x of [-1, 1]) {
        b.bend(m.tape, [v(x * 0.075, 0.853, 0.455), v(x * 0.06, 0.853, 0.67), v(x * 0.052, 0.868, 0.77), v(x * 0.052, 0.903, 0.805)].map((p) => p.add(bars)), 0.011, 10);
        b.box(black, v(x * 0.095, 0.87, 0.505).add(bars), 0.075, 0.018, 0.1);
        b.tube(black, v(x * 0.09, 0.833, 0.485).add(bars), v(x * 0.09, 0.868, 0.495).add(bars), 0.012);
        if (track) continue;
        // small brake levers in the ends of the horns
        b.tube(black, v(x * 0.2145, 0.823, 0.584).add(bars), v(x * 0.2165, 0.821, 0.612).add(bars), 0.0145, { end: 0.011 });
        b.bend(metal, [v(x * 0.2162, 0.823, 0.606), v(x * 0.217, 0.812, 0.638), v(x * 0.216, 0.785, 0.664), v(x * 0.214, 0.758, 0.672)].map((p) => p.add(bars)), 0.0055, 6, 5);
      }
    } else {
      const drop = (x: number) => [v(x * 0.185, 0.9, 0.462), v(x * 0.205, 0.898, 0.51), v(x * 0.206, 0.88, 0.555), v(x * 0.207, 0.82, 0.565), v(x * 0.208, 0.775, 0.52), v(x * 0.21, 0.768, 0.45)].map((p) => p.add(bars));
      b.bend(m.tape, [...drop(-1).reverse(), stemEnd, ...drop(1)], 0.0145, 44);
      for (const x of [-1, 1]) {
        // the hoods the hands rest on, and the brake levers
        b.limb(black, v(x * 0.206, 0.9, 0.51).add(bars), v(x * 0.206, 0.945, 0.605).add(bars), [[0, 0.016], [0.4, 0.019], [0.85, 0.019], [1, 0.01]], 8);
        b.bend(metal, [v(x * 0.206, 0.92, 0.6), v(x * 0.207, 0.86, 0.615), v(x * 0.21, 0.8, 0.592)].map((p) => p.add(bars)), 0.007, 6, 5);
      }
    }
    // a bike computer, a bottle on the down tube and (not on the TT bike) one on the seat tube
    b.box(black, tt ? v(0, 0.863, 0.55).add(bars) : v(0, 0.925, 0.47).add(bars), 0.05, 0.012, 0.07, -0.25);
    const bottle = (p: THREE.Vector3, dir: THREE.Vector3) => {
      const end = p.clone().addScaledVector(dir, 0.17);
      b.limb(m.white, p, end, [[0, 0.031], [0.62, 0.033], [0.7, 0.028], [0.8, 0.032], [0.97, 0.03]], 10);
      b.limb(m.kit, p, end, [[0.97, 0.031], [1.05, 0.028], [1.08, 0.013], [1.2, 0.012]], 10);
      b.limb(black, p, end, [[-0.03, 0.033], [0.06, 0.034]], 10);
      b.limb(black, p, end, [[0.42, 0.036], [0.48, 0.036]], 10);
    };
    const down = downTop.clone().sub(bb).normalize();
    if (!track) bottle(bb.clone().addScaledVector(down, 0.17).add(v(0, 0.037, -0.04)), down);
    if (!tt) {
      const up = seat.clone().sub(bb).normalize();
      bottle(bb.clone().addScaledVector(up, 0.14).add(v(0, 0.018, 0.052)), up);
    }

    // the chain, from the big ring to the sprockets and back through the derailleur (a track bike has one gear, and none)
    const cx = -0.052;
    b.tube(chain, v(cx, rear.y + 0.046, rear.z), v(cx, bb.y + 0.096, bb.z), 0.0055, { seg: 4 });
    if (track) b.tube(chain, v(cx, bb.y - 0.096, bb.z), v(cx, rear.y - 0.046, rear.z), 0.0055, { seg: 4 });
    else {
      const [mechUp, mechLow] = [v(cx, 0.262, rear.z + 0.018), v(cx, 0.2, rear.z + 0.045)];
      b.tube(chain, v(cx, bb.y - 0.096, bb.z), mechLow.clone().add(v(0, -0.014, 0)), 0.0055, { seg: 4 });
      b.tube(chain, mechUp.clone().add(v(0, 0, -0.012)), v(cx, rear.y - 0.02, rear.z + 0.045), 0.0055, { seg: 4 });
      b.tube(metal, mechUp, mechLow, 0.009, { seg: 5 });
      b.tube(metal, v(-0.062, rear.y, rear.z), mechUp, 0.01, { seg: 5 });
      for (const p of [mechUp, mechLow]) b.tube(black, p.clone().add(v(-0.006, 0, 0)), p.clone().add(v(0.006, 0, 0)), 0.018, { seg: 10 });
    }
    b.build(this.raised);
    for (const o of this.raised.children) if ((o as THREE.Mesh).material === frame) projectFrame(o as THREE.Mesh);

    // the crankset turns: rings on the right, an arm each side
    const c = new Batch();
    c.add(m.ring, hoop([[0.099, 0.0035], [0.082, 0.0035]], 0, Math.PI * 2, 30).translate(cx, 0, 0));
    c.add(metal, hoop([[0.076, 0.003], [0.064, 0.003]], 0, Math.PI * 2, 24).translate(cx + 0.011, 0, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.5;
      c.tube(black, v(cx - 0.004, 0, 0), v(cx, Math.cos(a) * 0.088, Math.sin(a) * 0.088), 0.01, { end: 0.007, seg: 5 });
    }
    for (const side of [-1, 1]) {
      // the right pedal leads: up when the crank angle is 0
      const y = side > 0 ? -CRANK_R : CRANK_R;
      c.tube(black, v(side * 0.075, 0, 0), v(side * 0.09, y, 0), 0.016, { end: 0.012, seg: 6 });
      c.tube(metal, v(side * 0.085, y, 0), v(side * 0.125, y, 0), 0.007, { seg: 6 });
    }
    c.build(this.crankset);
    this.crankset.position.copy(bb);
    this.raised.add(this.crankset);
  }

  /** a stiff-soled shoe round the pedal axle (its origin), toes forwards */
  private buildShoe(foot: THREE.Group, m: { side: number } & Record<'shoe' | 'black' | 'metal' | 'trim', THREE.Material>) {
    const ring = (z: number, y: number, w: number, h: number, under = 1): Ring => ({ c: v(0, y, z), a: v(w, 0, 0), b: v(0, h, 0), under });
    new Batch()
      .add(m.shoe, loft([ring(-0.165, 0.05, 0.016, 0.018), ring(-0.155, 0.05, 0.03, 0.035, 0.8), ring(-0.11, 0.05, 0.034, 0.045, 0.6), ring(-0.06, 0.045, 0.033, 0.036, 0.6), ring(0.0, 0.036, 0.041, 0.026, 0.6), ring(0.06, 0.033, 0.036, 0.018, 0.6), ring(0.098, 0.031, 0.014, 0.008)], { seg: 10 }))
      .add(m.black, loft([ring(-0.168, 0.024, 0.02, 0.008), ring(-0.11, 0.024, 0.031, 0.009), ring(-0.05, 0.02, 0.028, 0.009), ring(0.01, 0.018, 0.041, 0.009), ring(0.065, 0.019, 0.036, 0.009), ring(0.105, 0.024, 0.014, 0.006)], { seg: 10 }))
      // straps across the top, a colored heel, and the pedal it's clipped to
      .box(m.trim, v(0, 0.052, 0.012), 0.066, 0.02, 0.016, 0.3)
      .box(m.trim, v(0, 0.066, -0.034), 0.056, 0.022, 0.016, 0.35)
      .box(m.trim, v(0, 0.062, -0.161), 0.022, 0.036, 0.012)
      .box(m.metal, v(0, 0.003, 0), 0.062, 0.018, 0.06)
      .build(foot);
  }

  /** from the shorts up to the collar, and the arms down to the bars */
  private buildBody(hips: THREE.Vector3, shoulder: THREE.Vector3, m: { tt: boolean; look: Look; cloth: Cloth } & Record<'kit' | 'seam' | 'shorts' | 'skin' | 'black' | 'trim', THREE.Material>) {
    const spine = new THREE.Vector3().subVectors(shoulder, hips);
    const len = spine.length();
    const u = spine.clone().normalize();
    const back = v(0, u.z, -u.y);
    // [how far up the back (0 hips, 1 shoulders), half its width, half its depth, how far the back arches]
    type Slice = [number, number, number, number];
    const body: Slice[] = [
      [-0.19, 0.07, 0.055, 0.006],
      [-0.13, 0.106, 0.084, 0.006],
      [0, 0.127, 0.1, 0.004],
      [0.12, 0.124, 0.096, 0.008],
      [0.26, 0.118, 0.09, 0.016],
      [0.44, 0.127, 0.092, 0.026],
      [0.62, 0.146, 0.096, 0.03],
      [0.8, 0.158, 0.09, 0.024],
      [0.92, 0.142, 0.076, 0.01],
      [1.01, 0.086, 0.058, 0.002],
      [1.05, 0.05, 0.045, 0],
    ];
    const slice = (t: number): Slice => {
      const i = Math.max(1, body.findIndex((r) => r[0] >= t));
      const [a, b] = [body[i - 1], body[i]];
      const k = (t - a[0]) / (b[0] - a[0]);
      return a.map((x, j) => x + (b[j] - x) * k) as Slice;
    };
    const ring = ([t, w, d, arch]: Slice, out = 0): Ring => ({ c: hips.clone().addScaledVector(u, t * len).addScaledVector(back, arch), a: v(w + out, 0, 0), b: back.clone().multiplyScalar(d + out) });
    /** a band or panel lying on the body between two heights */
    const over = (t0: number, t1: number, out: number, arc?: [number, number], seg = 20) => loft([t0, (t0 + t1) / 2, t1].map((t) => ring(slice(t), out)), { arc, seg });
    const b = new Batch();
    const { bars } = this.bike;
    const HEM = 0.1;
    b.add(m.shorts, loft([...body.filter((r) => r[0] < 0.2)].map((r) => ring(r)), { seg: 20 }));
    b.add(m.cloth.torso, loft([slice(HEM), ...body.filter((r) => r[0] > HEM)].map((r) => ring(r, 0.005)), { seg: 28, repeat: m.cloth.repeat }));
    if (m.look.design !== 'suit') b.add(m.seam, over(HEM - 0.01, HEM + 0.025, 0.009));
    // three pockets across the small of the back (only their tops on a patterned cloth, which runs on over them), a darker panel down each side
    const { design } = m.look;
    const patterned = !['plain', 'band', 'polka', 'stars', 'wool'].includes(design);
    const suit = design === 'suit';
    const [l, r] = [Math.PI * 0.23, Math.PI * 0.77];
    if (!patterned) b.add(m.seam, over(0.13, 0.33, 0.011, [l, r], 8));
    if (!suit) b.add(m.trim, over(0.32, 0.342, 0.013, [l, r], 8));
    if (!suit) for (const at of [0.41, 0.59]) b.add(m.shorts, over(0.13, 0.325, 0.013, [Math.PI * at - 0.02, Math.PI * at + 0.02], 1));
    if (m.look.design === 'band') {
      for (const c of [0, Math.PI]) b.add(m.seam, loft([0.13, 0.26, 0.44, 0.62, 0.78].map((t) => ring(slice(t), 0.008)), { arc: [c - 0.3, c + 0.3], seg: 2 }));
      b.add(m.trim, over(0.56, 0.64, 0.011));
      b.add(m.seam, over(0.66, 0.69, 0.011));
    }
    b.add(m.trim, over(0.995, 1.04, 0.01, undefined, 18));
    b.limb(m.skin, shoulder.clone().addScaledVector(u, -0.02), shoulder.clone().add(v(0, 0.125, 0.085)), [[0, 0.056], [0.4, 0.048], [1, 0.047]], 10);

    for (const side of [-1, 1]) {
      const sh = shoulder.clone().add(m.tt ? v(side * 0.145, -0.03, -0.02) : v(side * 0.15, -0.035, -0.015));
      // road bike: a relaxed bend at the elbow, hands on the hoods; TT bike: forearms on the pads
      const el = m.tt ? v(side * 0.105, 0.923, 0.475).add(bars) : v(side * 0.2, 1.085, 0.305).add(bars);
      const hand = m.tt ? v(side * 0.056, 0.913, 0.75).add(bars) : v(side * 0.206, 0.957, 0.535).add(bars);
      b.limb(m.cloth.sleeves[side > 0 ? 0 : 1], sh, el, [[-0.17, 0.03], [-0.1, 0.05], [0.06, 0.059], [0.35, 0.054], [0.7, 0.047]], 14, m.cloth.sleeveRepeat);
      b.limb(m.trim, sh, el, [[0.62, 0.0505], [0.71, 0.0488]], 14);
      if (m.look.sleeves === 'ranks') for (const t of [0.2, 0.32, 0.44]) b.limb(m.trim, sh, el, [[t, 0.0592 - t * 0.012], [t + 0.055, 0.0586 - t * 0.012]], 14);
      // a speed suit's sleeves run down to the gloves
      const arm = suit ? m.kit : m.look.sleeves === 'warmers' ? m.trim : m.skin;
      b.limb(arm, sh, el, [[0.66, 0.041], [0.88, 0.038], [1.02, 0.037], [1.09, 0.024]], 9);
      b.limb(arm, el, hand, [[-0.09, 0.024], [0, 0.037], [0.25, 0.04], [0.6, 0.032], [0.9, 0.025]], 9);
      // gloves, with the fingers curled round the hood or the extension
      b.limb(m.black, el, hand, [[0.8, 0.028], [0.88, 0.029], [0.96, 0.034], [1.12, 0.036], [1.2, 0.024]], 9);
      const grip = m.tt ? v(side * 0.054, 0.893, 0.785).add(bars) : v(side * 0.206, 0.925, 0.575).add(bars);
      for (let i = 0; i < 4; i++) {
        const f = m.tt ? v(0, 0.012 - i * 0.014, 0.004 * i) : v(0, 0.012 - i * 0.011, 0.008 - i * 0.017);
        b.box(i < 3 ? m.black : m.skin, grip.clone().add(f), 0.054, 0.013, 0.036, m.tt ? 0 : 0.5);
      }
      b.tube(m.skin, hand.clone().add(v(-side * 0.026, 0, 0)), grip.clone().add(v(-side * 0.028, 0.008, 0.01)), 0.01, { seg: 6 });
    }
    b.build(this.torso);
  }

  private buildHead(at: THREE.Vector3, m: { look: Look } & Record<'kit' | 'skin' | 'hair' | 'black' | 'white' | 'gold' | 'trim', THREE.Material>) {
    const b = new Batch();
    const p = (x: number, y: number, z: number) => at.clone().add(v(x, y, z));
    const ring = (z: number, y: number, w: number, h: number, under = 1): Ring => ({ c: p(0, y, z), a: v(w, 0, 0), b: v(0, h, 0), under });
    b.at(m.skin, headShape(), p(0, -0.005, 0));
    this.buildHair(b, m.hair, m.look.hairStyle, p);
    if (m.look.glasses !== 'none') {
      // a wraparound lens, closer to the face under a beanie so that it goes up behind the brim
      const [top, low, out] = m.look.head === 'beanie' ? [0.0985, 0.098, 0.0035] : [0.099, 0.094, 0.008];
      b.add(LENS[m.look.glasses](), new THREE.CylinderGeometry(top, low, 0.046, 12, 1, false, -1.25, 2.5).translate(0, 0.012, out).applyMatrix4(new THREE.Matrix4().setPosition(at)));
      for (const x of [-1, 1]) b.box(m.trim, p(x * 0.091, 0.022, 0.005), 0.008, 0.012, 0.07);
    }

    const { head } = m.look;
    if (head === 'aero' || head === 'aeroGold' || head === 'laurel') {
      // a teardrop with a short tail, a stripe down the middle and two slots at the front
      const shell: [number, number, number, number][] = [
        [-0.245, 0.03, 0.012, 0.012],
        [-0.215, 0.03, 0.042, 0.036],
        [-0.15, 0.03, 0.082, 0.07],
        [-0.07, 0.028, 0.108, 0.1],
        [0.01, 0.026, 0.113, 0.108],
        [0.075, 0.032, 0.097, 0.088],
        [0.118, 0.04, 0.06, 0.054],
        [0.132, 0.044, 0.02, 0.02],
      ];
      const golden = head === 'aeroGold';
      const laurel = head === 'laurel';
      b.add(golden ? m.gold : laurel ? m.white : m.kit, loft(shell.map(([z, y, w, h]) => ring(z, y, w, h, 0.34)), { seg: 16 }));
      b.add(golden ? m.white : laurel ? m.gold : m.trim, loft(shell.slice(1, -1).map(([z, y, w, h]) => ring(z, y, w * 0.2, h + 0.004, 0)), { seg: 10 }));
      for (const x of [-1, 1]) {
        // a wreath of golden leaves, from the back round to the brow
        if (laurel)
          for (let i = 0; i < 9; i++) {
            const a = -1.15 + i * 0.3;
            for (const up of [0, 1]) {
              const leaf = new THREE.OctahedronGeometry(0.026).scale(0.32, 0.5, 1).rotateX(up ? -0.75 : 0.45);
              b.at(m.gold, leaf, p(x * 0.121 * Math.cos(a), 0.05 + up * 0.024 + i * 0.003, 0.118 * Math.sin(a)), 0, -x * a);
            }
          }
        b.box(m.black, p(x * 0.045, 0.098, 0.074), 0.016, 0.014, 0.06, 0.75, 0, -x * 0.42);
        b.box(m.black, p(x * 0.052, 0.082, -0.15), 0.014, 0.012, 0.055, -0.42, x * 0.35, -x * 0.7);
      }
    } else if (head === 'leather') {
      // padded leather strips from front to back, tied by a band, over the rider's own hair
      const leather = new THREE.MeshLambertMaterial({ color: '#7a4a24' });
      b.at(m.look.hairStyle === 'shaved' ? m.skin : m.hair, new THREE.SphereGeometry(0.104, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.92, 1, 1.02), p(0, 0.02, -0.002), -0.08);
      for (let i = -2; i <= 2; i++) {
        const tilt = i * 0.46;
        const arc = Array.from({ length: 9 }, (_, k) => {
          const a = (k / 8) * Math.PI;
          const [up, along] = [Math.sin(a) * 0.115, Math.cos(a) * (0.112 - Math.abs(i) * 0.012)];
          return p(Math.sin(tilt) * up * 0.95 + i * 0.014, 0.03 + Math.cos(tilt) * up, along - 0.004);
        });
        b.bend(leather, arc, 0.0135, 14, 6);
      }
      b.add(leather, new THREE.TorusGeometry(0.106, 0.012, 6, 20).rotateX(Math.PI / 2).scale(0.93, 1, 1.03).applyMatrix4(new THREE.Matrix4().setPosition(p(0, 0.032, -0.003))));
    } else if (head === 'beanie') {
      // knitted, with a turned-up brim and a bobble
      const dome = new THREE.SphereGeometry(0.112, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.95, 1.05, 1.02);
      b.at(m.kit, dome, p(0, 0.022, -0.006), -0.1);
      b.at(m.trim, new THREE.CylinderGeometry(0.119, 0.117, 0.036, 18, 1).scale(0.95, 1, 1.02), p(0, 0.034, -0.007), -0.1);
      b.at(m.trim, new THREE.IcosahedronGeometry(0.033, 1), p(0, 0.152, -0.02));
    } else if (head === 'visor') {
      // a smooth, short shell, with a dark visor down over the eyes
      const shell: [number, number, number, number][] = [[-0.165, 0.03, 0.03, 0.03], [-0.14, 0.03, 0.072, 0.066], [-0.07, 0.028, 0.108, 0.102], [0.01, 0.026, 0.114, 0.11], [0.075, 0.032, 0.1, 0.09], [0.112, 0.042, 0.062, 0.054], [0.126, 0.046, 0.02, 0.02]];
      b.add(m.kit, loft(shell.map(([z, y, w, h]) => ring(z, y, w, h, 0.34)), { seg: 16 }));
      b.add(m.trim, loft(shell.slice(1, -1).map(([z, y, w, h]) => ring(z, y, w * 0.32, h + 0.004, 0)), { seg: 10 }));
      b.add(LENS.mirror(), new THREE.CylinderGeometry(0.122, 0.108, 0.082, 14, 1, false, -1.2, 2.4).applyMatrix4(new THREE.Matrix4().setPosition(p(0, 0.008, 0.004))));
    } else if (head === 'snow') {
      // a mountain to wear: rock below, snow on top, and a ridge of peaks
      const rock = new THREE.MeshLambertMaterial({ color: '#56627f', flatShading: true });
      const snow = new THREE.MeshLambertMaterial({ color: '#f6f9ff', emissive: '#26344f', flatShading: true });
      const dome = (r: number, down: number) => new THREE.SphereGeometry(r, 11, 6, 0, Math.PI * 2, 0, down).scale(0.96, 1, 1.12);
      b.at(rock, dome(0.115, Math.PI / 2), p(0, 0.022, -0.01), -0.1);
      b.at(snow, dome(0.119, Math.PI * 0.31), p(0, 0.024, -0.01), -0.1);
      for (const [x, z, r, h] of [[0.004, -0.015, 0.068, 0.092], [0.054, -0.055, 0.05, 0.066], [-0.052, 0.03, 0.05, 0.07], [-0.034, -0.09, 0.046, 0.056], [0.03, 0.058, 0.042, 0.052]]) {
        const foot = 0.106 - (x * x + z * z) * 6;
        b.at(rock, new THREE.ConeGeometry(r, h, 5), p(x, foot + h / 2, z), 0, x * 40);
        b.at(snow, new THREE.ConeGeometry(r * 0.62, h * 0.6, 5), p(x, foot + h * 0.72, z), 0, x * 40);
      }
    } else if (head === 'helmet') {
      // ribs from front to back over a dark liner, so the gaps read as vents
      const dome = (r: number, from: number, arc: number) =>
        new THREE.SphereGeometry(r, Math.max(2, Math.round(arc * 5)), 10, from, arc).rotateX(Math.PI / 2).scale(1, 0.94, 1.2).rotateX(-0.1).applyMatrix4(new THREE.Matrix4().setPosition(p(0, 0.028, -0.008)));
      b.add(m.black, dome(0.103, Math.PI, Math.PI));
      const N = 5;
      const step = Math.PI / N;
      for (let i = 0; i < N; i++) b.add(i === 2 ? m.trim : m.kit, dome(0.113, Math.PI + step * (i + 0.16), step * 0.68));
      for (const [f, arc] of [[Math.PI - 0.16, 0.24], [Math.PI * 2 - 0.08, 0.24]]) b.add(m.kit, dome(0.114, f, arc));
    } else {
      // a cotton cap: a stripe over the top and a short peak
      const dome = new THREE.SphereGeometry(0.106, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 1, 1);
      b.at(m.white, dome, p(0, 0.02, -0.002), -0.08);
      b.add(m.kit, loft([-0.1, -0.075, -0.03, 0.02, 0.07, 0.096].map((z) => ring(z, 0.02, 0.02, Math.sqrt(Math.max(0.0001, 0.11 ** 2 - z * z)), 0)), { seg: 8 }));
      b.add(m.kit, loft([ring(0.07, 0.036, 0.07, 0.007), ring(0.12, 0.034, 0.058, 0.006), ring(0.15, 0.028, 0.03, 0.004)], { seg: 10 }));
    }
    // the parts are placed from the ground up, so shift them to hang from the neck
    const neck = p(0, -0.08, -0.05);
    const parts = new THREE.Group();
    parts.position.copy(neck).negate();
    b.build(parts);
    this.head.position.copy(neck);
    this.head.add(parts);
    this.torso.add(this.head);
  }

  /** what shows below a helmet or cap, at the back of the head */
  private buildHair(b: Batch, mat: THREE.Material, style: Self['hairStyle'], p: (x: number, y: number, z: number) => THREE.Vector3) {
    if (style === 'shaved') return;
    const ring = (z: number, y: number, w: number, h: number): Ring => ({ c: p(0, y, z), a: v(w, 0, 0), b: v(0, h, 0) });
    b.add(mat, loft([ring(-0.106, -0.012, 0.03, 0.026), ring(-0.088, -0.014, 0.066, 0.05), ring(-0.05, -0.012, 0.089, 0.052), ring(-0.02, -0.004, 0.09, 0.03)], { seg: 12 }));
    if (style === 'curly') {
      // tight curls from ear to ear, in two rows
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.7;
        b.at(mat, new THREE.IcosahedronGeometry(0.036, 0), p(Math.sin(a) * 0.092, -0.014, -Math.cos(a) * 0.098), i, i * 2);
        if (i % 2) b.at(mat, new THREE.IcosahedronGeometry(0.034, 0), p(Math.sin(a) * 0.078, -0.055, -Math.cos(a) * 0.088), i * 3, i);
      }
    } else if (style === 'long') {
      // down to the shoulders, wider at the bottom
      const fall = (y: number, z: number, w: number, d: number): Ring => ({ c: p(0, y, z), a: v(w, 0, 0), b: v(0, 0, d) });
      b.add(mat, loft([fall(0.01, -0.055, 0.086, 0.045), fall(-0.05, -0.075, 0.09, 0.042), fall(-0.11, -0.095, 0.094, 0.036), fall(-0.17, -0.115, 0.086, 0.028), fall(-0.2, -0.122, 0.05, 0.014)], { seg: 12 }));
    } else if (style === 'ponytail') {
      const [from, to] = [p(0, 0, -0.1), p(0, -0.085, -0.29)];
      b.limb(mat, from, to, [[-0.05, 0.016], [0.08, 0.02], [0.3, 0.034, 0.012], [0.65, 0.032, 0.014], [0.95, 0.016, 0.004], [1.05, 0.004]], 8);
    }
  }

  /** Only the bike, for a closer look at it. */
  dismount() {
    this.torso.visible = false;
    for (const { thigh, shin, foot } of this.legs) thigh.visible = shin.visible = foot.visible = false;
  }

  /** Where a part of the rider or bike is, for a closer look at it. */
  spot(part: 'head' | 'chest' | 'arm' | 'ankle'): THREE.Vector3 {
    const near = this.legs.find((l) => l.side < 0)!;
    if (part === 'ankle') return near.foot.position.clone().add(v(0, 0.12 + RAISE_M, -0.03));
    const head = this.head.position.clone().add(this.raised.position);
    return part === 'head' ? head.add(v(0, 0.1, 0.06)) : part === 'arm' ? head.add(v(-0.15, -0.2, -0.04)) : head.add(v(0, -0.24, -0.2));
  }

  /** Let the head hang forward by this much (radians), or lift it if negative. */
  nod(angle: number) {
    this.head.rotation.x = angle;
  }

  /** Face this way, leaning over to the right by so much (radians), or to the left if negative. */
  face(way: { x: number; y: number; z: number }, lean: number) {
    const { x, y, z } = this.group.position;
    this.group.lookAt(x + way.x, y + way.y, z + way.z);
    this.group.rotateZ(lean);
    this.head.rotation.z = -lean * LEVEL;
  }

  /** `rush` is how fast the trail streams, for a picture of a rider who isn't going anywhere. */
  update(dt: number, cadence: number, speed: number, rush = speed) {
    this.time += dt;
    this.crank += (cadence / 60) * Math.PI * 2 * dt;
    this.wheelSpin += (speed / TIRE_R) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    this.crankset.rotation.x = this.crank;
    // a gentle bob with the pedal stroke
    this.torso.position.y = Math.sin(this.crank * 2) * 0.006 * Math.min(1, cadence / 60);
    if (this.hues) {
      const [mid, reach] = this.hues;
      const turn = this.time * 0.08;
      this.glow!.material.color.setHSL(reach === 0.5 ? turn % 1 : mid + Math.sin(turn * 5) * reach, 0.9, 0.65);
    }
    for (const m of this.skies) drift(m, dt);
    this.trail?.update(dt, rush);
    if (this.glow) this.glow.scale.setScalar(GLOW_M * (1 + Math.sin(this.time * 2.5) * 0.05));
    for (const w of this.wings) w.rotation.z = w.userData.side * (0.12 + Math.sin(this.time * 3) * 0.12);
    if (this.sparkles) {
      for (const m of this.sparkles.children) {
        const u = m.userData as { a: number; r: number; y: number; phase: number };
        const a = u.a + this.time * 0.6;
        m.position.set(Math.cos(a) * u.r, u.y + Math.sin(this.time * 1.3 + u.phase) * 0.08, Math.sin(a) * u.r);
        m.scale.setScalar(0.4 + 0.6 * Math.abs(Math.sin(this.time * 2.2 + u.phase)));
        m.rotation.y = this.time * 2;
      }
    }
    const { bb, hips } = this.bike;
    for (const leg of this.legs) {
      const a = this.crank + (leg.side > 0 ? Math.PI : 0);
      const pedal = v(leg.side * 0.118, bb.y + CRANK_R * Math.cos(a), bb.z + CRANK_R * Math.sin(a));
      const hip = v(leg.side * 0.085, hips.y + this.torso.position.y, hips.z);
      // toes point down a little, most as the foot comes up behind
      const tip = 0.28 - 0.2 * Math.sin(a);
      const ankle = ANKLE.clone().applyAxisAngle(X, tip).add(pedal);
      // two-bone IK in the side plane, knee forward
      const dz = ankle.z - hip.z;
      const dy = ankle.y - hip.y;
      const D = Math.min(THIGH + SHIN - 0.001, Math.hypot(dz, dy));
      const t = Math.atan2(dy, dz) + Math.acos((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D));
      const knee = v(leg.side * 0.1, hip.y + THIGH * Math.sin(t), hip.z + THIGH * Math.cos(t));
      placeLimb(leg.thigh, hip, knee);
      placeLimb(leg.shin, knee, ankle);
      leg.foot.position.copy(pedal);
      leg.foot.rotation.x = tip;
    }
  }
}
