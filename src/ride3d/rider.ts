/**
 * The low-poly rider and bike, wearing whatever their look says (game/look.ts). Legs pedal with two-bone IK at the
 * rider's cadence; wheels spin with road speed.
 *
 * x runs across the bike (the rider's right is −x, where the chain is), y up and z forwards.
 */
import * as THREE from 'three';
import type { Gear, Look, Self } from '../game/look';
import { asLight } from './lights';
import { Batch, limb, loft, placeLimb, v, type Ring } from './riderParts';

const X = v(1, 0, 0);
const BB = v(0, 0.29, -0.03);
const REAR = v(0, 0.34, -0.5);
const FRONT = v(0, 0.34, 0.54);
const CRANK_R = 0.17;
const THIGH = 0.425;
const SHIN = 0.405;
/** the ankle from the pedal axle, with the foot level: the ball of the foot is over the pedal */
const ANKLE = v(0, 0.085, -0.115);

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

/** Dots of one color on another, tiled round the body and sleeves. */
function polkaTexture(cloth: string, dots: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = cloth;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = dots;
  for (const [x, y] of [[16, 16], [48, 48]]) {
    g.beginPath();
    g.arc(x, y, 8, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** One wing, spreading toward +x from its root: a curved leading edge and a scalloped, feathered trailing edge. */
function wingGeometry() {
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
  return new THREE.ShapeGeometry(s, 4);
}

/** a ring round the wheel's axle (x) with this cross-section: [radius, half its width], from the rim inwards */
function hoop(profile: [number, number][], from = 0, arc = Math.PI * 2, seg = 36) {
  const side = profile.map(([r, w]) => new THREE.Vector2(r, w));
  const back = profile.map(([r, w]) => new THREE.Vector2(r, -w)).reverse();
  return new THREE.LatheGeometry([...back, ...side], Math.max(2, Math.round((seg * arc) / (Math.PI * 2))), from, arc).rotateZ(-Math.PI / 2);
}

interface Leg {
  thigh: THREE.Object3D;
  shin: THREE.Object3D;
  foot: THREE.Object3D;
  side: number;
}

export class RiderModel {
  readonly group = new THREE.Group();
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
  private time = 0;
  /** hips sit a touch lower on the TT bike */
  private hipY: number;

  /** `plain` leaves out the glow, wings and sparkles (for the ghost and the pacer) */
  constructor(look: Look, plain = false) {
    const tt = look.frame === 'tt';
    // one material for each color, so parts that share a color are drawn together
    const paints = new Map<string, THREE.MeshLambertMaterial>();
    const paint = (color: string) => {
      const m = paints.get(color) ?? new THREE.MeshLambertMaterial({ color, flatShading: true });
      paints.set(color, m);
      return m;
    };
    const tone = (k: number) => `#${new THREE.Color(look.kit).multiplyScalar(k).getHexString()}`;
    const kit = paint(look.kit);
    const kitDark = paint(tone(0.45));
    const seam = paint(tone(0.74));
    const shorts = paint('#1d1f26');
    const skin = paint(look.skin);
    const black = paint('#15161a');
    const metal = paint('#8d939c');
    const white = paint('#f5f6f8');
    const light = new THREE.MeshLambertMaterial({ color: '#ff3b30', emissive: '#d01810', flatShading: true });
    const gold = new THREE.MeshLambertMaterial({ color: '#ffd54f', emissive: '#4a3600', flatShading: true });
    const frame = look.paint === 'carbon' ? paint('#24262d') : look.paint === 'gold' ? paint('#d9b44a') : paint(look.paint);
    const trim = look.accent === 'gold' ? gold : paint(look.accent);
    const polka = look.design === 'polka';
    const jersey = polka ? new THREE.MeshLambertMaterial({ map: polkaTexture(look.kit, look.accent === 'gold' ? '#ffd54f' : look.accent), flatShading: true }) : kit;
    const [socks, shoes] = [paint(look.socks), paint(look.shoes)];
    /** the second color, or the first where it wouldn't show */
    const on = (cloth: string) => (look.accent === cloth ? kit : trim);

    this.hipY = tt ? 0.965 : 0.98;
    const hips = v(0, this.hipY, -0.2);
    const shoulder = tt ? v(0, 1.2, 0.32) : v(0, 1.33, 0.2);

    this.buildWheel(REAR, look.rear, { kitDark, gold, black, metal, white, trim });
    this.buildWheel(FRONT, look.front, { kitDark, gold, black, metal, white, trim });
    this.buildBike({ tt, frame, black, metal, white, light, kit, tape: paint(look.tape), ring: look.paint === 'gold' ? gold : black });
    this.group.add(this.torso);
    this.buildBody(hips, shoulder, { tt, jersey, kit, seam, shorts, skin, black, trim, design: look.design });
    this.buildHead(shoulder.clone().add(v(0, 0.145, 0.115)), { look, kit, skin, hair: paint(look.hair), black, white, gold, trim });

    for (const side of [-1, 1]) {
      const thigh = new THREE.Group();
      const shin = new THREE.Group();
      const foot = new THREE.Group();
      // bib shorts to above the knee, with a gripper at the hem
      new Batch()
        .add(shorts, limb([[-0.06, 0.05], [0, 0.074], [0.2, 0.079, 0.006], [0.5, 0.071, 0.006], [0.74, 0.06]], 10))
        .add(polka ? trim : kit, limb([[0.69, 0.0635], [0.74, 0.0615]], 10))
        .add(skin, limb([[0.72, 0.056], [0.9, 0.05], [1, 0.05, -0.004], [1.07, 0.034]], 10))
        .build(thigh);
      new Batch()
        .add(skin, limb([[-0.04, 0.036], [0.04, 0.047], [0.2, 0.053, 0.012], [0.34, 0.053, 0.016], [0.52, 0.043, 0.01], [0.74, 0.032, 0.002]], 10))
        .add(socks, limb([[0.66, 0.0375, 0.004], [0.8, 0.034, 0.001], [1, 0.034]], 10))
        .add(on(look.socks), limb([[0.69, 0.0385, 0.004], [0.73, 0.037, 0.003]], 10))
        .build(shin);
      this.buildShoe(foot, { side, shoe: shoes, black, metal, trim: on(look.shoes) });
      this.group.add(thigh, shin, foot);
      this.legs.push({ thigh, shin, foot, side });
    }

    // a soft halo that fades out at its edge
    if (look.glow !== 'off' && !plain) {
      this.glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: haloTexture(), color: look.glow === 'ember' ? '#ff7043' : '#ffd54f', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      this.glow.scale.setScalar(2.4);
      this.glow.position.set(0, 0.9, 0);
      this.group.add(this.glow);
    }

    // feathered wings on the back, gently beating
    if (look.wings === 'on' && !plain) {
      const wingMat = new THREE.MeshLambertMaterial({ color: '#fff6e0', emissive: '#8a6a2a', side: THREE.DoubleSide, flatShading: true });
      const root = shoulder.clone().lerp(hips, 0.3).add(v(0, 0.02, -0.12));
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.copy(root).add(v(side * 0.08, 0, 0));
        const wing = new THREE.Mesh(wingGeometry(), wingMat);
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
    if (look.sparkles === 'on' && !plain) {
      this.sparkles = new THREE.Group();
      const sparkMat = asLight(new THREE.MeshBasicMaterial({ color: '#fffde7', fog: false }));
      const geo = new THREE.OctahedronGeometry(0.035);
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(geo, sparkMat);
        const a = (i / 18) * Math.PI * 2;
        m.userData = { a, r: 0.75 + (i % 3) * 0.22, y: 0.35 + ((i * 7) % 11) / 8, phase: i * 1.7 };
        this.sparkles.add(m);
      }
      this.group.add(this.sparkles);
    }
    this.update(0, 0, 0);
  }

  private buildWheel(at: THREE.Vector3, kind: Gear['rear'], m: Record<'kitDark' | 'gold' | 'black' | 'metal' | 'white' | 'trim', THREE.Material>) {
    const golden = kind === 'deepGold' || kind === 'bladesGold';
    const blades = kind === 'blades' || kind === 'bladesGold';
    const deep = kind !== 'box';
    const rim = golden ? m.gold : m.kitDark;
    const flash = golden ? m.white : m.trim;
    const b = new Batch();
    b.add(m.black, new THREE.TorusGeometry(0.335, 0.022, 8, 40).rotateY(Math.PI / 2));
    b.tube(m.metal, v(-0.055, 0, 0), v(0.055, 0, 0), 0.012);
    if (kind === 'disc') {
      // a disc, with flashes of trim so you can see it turn
      b.add(m.kitDark, hoop([[0.32, 0.013], [0, 0.024]]));
      for (let i = 0; i < 3; i++) b.add(flash, hoop([[0.255, 0.0175], [0.215, 0.0193]], (i * Math.PI * 2) / 3, 0.9));
    } else {
      // box-section rims, or deep ones in the kit color or gold
      b.add(deep ? rim : m.metal, hoop(deep ? [[0.32, 0.013], [0.272, 0.016], [0.245, 0.004]] : [[0.32, 0.013], [0.298, 0.011]]));
      if (deep) for (let i = 0; i < 2; i++) b.add(flash, hoop([[0.303, 0.0155], [0.278, 0.0175]], i * Math.PI, 0.8));
      if (blades) {
        // three broad blades
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3;
          const dir = v(0, Math.cos(a), Math.sin(a));
          const across = v(0, -Math.sin(a), Math.cos(a));
          b.add(m.white, loft([[0.01, 0.04], [0.1, 0.026], [0.2, 0.022], [0.262, 0.04]].map(([r, w]): Ring => ({ c: dir.clone().multiplyScalar(r), a: v(0.012, 0, 0), b: across.clone().multiplyScalar(w) })), { seg: 6 }));
        }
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
    if (at === REAR) for (let i = 0; i < 4; i++) b.tube(m.metal, v(-0.036 - i * 0.005, 0, 0), v(-0.039 - i * 0.005, 0, 0), 0.052 - i * 0.008, { seg: 14 });
    const w = new THREE.Group();
    b.build(w);
    w.position.copy(at);
    this.group.add(w);
    this.wheels.push(w);
  }

  private buildBike(m: { tt: boolean } & Record<'frame' | 'black' | 'metal' | 'white' | 'light' | 'kit' | 'tape' | 'ring', THREE.Material>) {
    const { tt, frame, black, metal } = m;
    const b = new Batch();
    const seat = v(0, 0.8, -0.2);
    const headTop = v(0, 0.86, 0.35);
    const headLow = v(0, 0.72, 0.385);
    // the TT bike's tubes are deep blades
    const aero = tt ? 1.9 : 1;
    b.tube(frame, BB, seat, 0.021, { aero });
    b.tube(frame, seat.clone().add(v(0, -0.01, 0)), headTop.clone().add(v(0, -0.02, 0)), 0.018, { end: 0.021, aero: tt ? 1.5 : 1 });
    b.tube(frame, BB, headLow.clone().add(v(0, 0.025, -0.005)), 0.024, { end: 0.022, aero: tt ? 1.6 : 1 });
    b.tube(frame, headLow, headTop, 0.029, { end: 0.026, seg: 10, aero: tt ? 1.4 : 1 });
    b.tube(frame, BB.clone().add(v(-0.045, 0, 0)), BB.clone().add(v(0.045, 0, 0)), 0.03, { seg: 10 });
    b.tube(frame, headLow.clone().add(v(-0.045, -0.012, 0.004)), headLow.clone().add(v(0.045, -0.012, 0.004)), 0.017);
    for (const x of [-1, 1]) {
      // the stays and the fork run either side of the wheels
      b.tube(frame, v(x * 0.032, 0.292, -0.06), v(x * 0.06, REAR.y, REAR.z), 0.012, { end: 0.009, aero: tt ? 1.6 : 1 });
      b.tube(frame, v(x * 0.02, tt ? 0.66 : 0.775, tt ? -0.155 : -0.195), v(x * 0.06, REAR.y, REAR.z), 0.01, { end: 0.008, aero: tt ? 1.6 : 1 });
      b.bend(frame, [v(x * 0.042, 0.712, 0.387), v(x * 0.052, 0.56, 0.43), v(x * 0.056, FRONT.y, FRONT.z)], 0.012, 8);
    }
    // seatpost, saddle on its rails, and a red light
    const saddleY = this.hipY - 0.085;
    b.tube(black, seat, v(0, saddleY - 0.03, -0.225), 0.014, { aero: tt ? 1.7 : 1 });
    b.box(metal, v(0, saddleY - 0.028, -0.22), 0.05, 0.012, 0.14);
    b.add(
      black,
      loft(
        ([[-0.36, 0.045, 0.012], [-0.345, 0.072, 0.02], [-0.29, 0.076, 0.024], [-0.22, 0.046, 0.024], [-0.12, 0.022, 0.02], [-0.075, 0.012, 0.012]] as const).map(([z, w, h]) => ({ c: v(0, saddleY, z), a: v(w, 0, 0), b: v(0, h, 0) })),
        { seg: 10 },
      ),
    );
    b.box(m.light, v(0, 0.835, -0.25), 0.032, 0.046, 0.02, 0.25);
    // brakes
    b.box(metal, v(0, 0.71, 0.412), 0.07, 0.034, 0.022, -0.2);
    b.box(metal, tt ? v(0, 0.635, -0.18) : v(0, 0.725, -0.232), 0.06, 0.028, 0.022, 0.5);

    const stemEnd = v(0, 0.9, 0.455);
    b.tube(black, headTop, v(0, 0.895, 0.342), 0.021, { seg: 10 });
    b.tube(black, v(0, 0.885, 0.342), stemEnd, 0.016);
    if (tt) {
      // a flat base bar with horns, and extensions with pads for the forearms
      b.bend(m.tape, [v(-0.215, 0.885, 0.57), v(-0.205, 0.885, 0.48), v(0, 0.9, 0.45), v(0.205, 0.885, 0.48), v(0.215, 0.885, 0.57)], 0.013, 18);
      for (const x of [-1, 1]) {
        b.bend(m.tape, [v(x * 0.075, 0.915, 0.42), v(x * 0.06, 0.915, 0.62), v(x * 0.052, 0.93, 0.72), v(x * 0.052, 0.965, 0.755)], 0.011, 10);
        b.box(black, v(x * 0.095, 0.932, 0.455), 0.075, 0.018, 0.1);
        b.tube(black, v(x * 0.09, 0.895, 0.45), v(x * 0.09, 0.93, 0.45), 0.012);
      }
    } else {
      const drop = (x: number) => [v(x * 0.185, 0.9, 0.462), v(x * 0.205, 0.898, 0.51), v(x * 0.206, 0.88, 0.555), v(x * 0.207, 0.82, 0.565), v(x * 0.208, 0.775, 0.52), v(x * 0.21, 0.768, 0.45)];
      b.bend(m.tape, [...drop(-1).reverse(), stemEnd, ...drop(1)], 0.0145, 44);
      for (const x of [-1, 1]) {
        // the hoods the hands rest on, and the brake levers
        b.limb(black, v(x * 0.206, 0.9, 0.51), v(x * 0.206, 0.945, 0.605), [[0, 0.016], [0.4, 0.019], [0.85, 0.019], [1, 0.01]], 8);
        b.bend(metal, [v(x * 0.206, 0.92, 0.6), v(x * 0.207, 0.86, 0.615), v(x * 0.21, 0.8, 0.592)], 0.007, 6, 5);
      }
    }
    // a bike computer, a bottle on the down tube and (not on the TT bike) one on the seat tube
    b.box(black, v(0, 0.925, tt ? 0.5 : 0.47), 0.05, 0.012, 0.07, -0.25);
    const bottle = (p: THREE.Vector3, dir: THREE.Vector3) => {
      const end = p.clone().addScaledVector(dir, 0.17);
      b.limb(m.white, p, end, [[0, 0.031], [0.62, 0.033], [0.7, 0.028], [0.8, 0.032], [0.97, 0.03]], 10);
      b.limb(m.kit, p, end, [[0.97, 0.031], [1.05, 0.028], [1.08, 0.013], [1.2, 0.012]], 10);
      b.limb(black, p, end, [[-0.03, 0.033], [0.06, 0.034]], 10);
      b.limb(black, p, end, [[0.42, 0.036], [0.48, 0.036]], 10);
    };
    const down = headLow.clone().sub(BB).normalize();
    bottle(BB.clone().addScaledVector(down, 0.17).add(v(0, 0.037, -0.04)), down);
    if (!tt) {
      const up = seat.clone().sub(BB).normalize();
      bottle(BB.clone().addScaledVector(up, 0.14).add(v(0, 0.018, 0.052)), up);
    }

    // the chain, from the big ring to the sprockets and back through the derailleur
    const cx = -0.052;
    const [mechUp, mechLow] = [v(cx, 0.262, -0.482), v(cx, 0.2, -0.455)];
    b.tube(black, v(cx, REAR.y + 0.046, REAR.z), v(cx, BB.y + 0.096, BB.z), 0.0055, { seg: 4 });
    b.tube(black, v(cx, BB.y - 0.096, BB.z), mechLow.clone().add(v(0, -0.014, 0)), 0.0055, { seg: 4 });
    b.tube(black, mechUp.clone().add(v(0, 0, -0.012)), v(cx, REAR.y - 0.02, REAR.z + 0.045), 0.0055, { seg: 4 });
    b.tube(metal, mechUp, mechLow, 0.009, { seg: 5 });
    b.tube(metal, v(-0.062, REAR.y, REAR.z), mechUp, 0.01, { seg: 5 });
    for (const p of [mechUp, mechLow]) b.tube(black, p.clone().add(v(-0.006, 0, 0)), p.clone().add(v(0.006, 0, 0)), 0.018, { seg: 10 });
    b.build(this.group);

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
    this.crankset.position.copy(BB);
    this.group.add(this.crankset);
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
  private buildBody(hips: THREE.Vector3, shoulder: THREE.Vector3, m: { tt: boolean; design: Gear['design'] } & Record<'jersey' | 'kit' | 'seam' | 'shorts' | 'skin' | 'black' | 'trim', THREE.Material>) {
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
    const over = (t0: number, t1: number, out: number, arc?: [number, number], seg = 14) => loft([t0, (t0 + t1) / 2, t1].map((t) => ring(slice(t), out)), { arc, seg });
    const b = new Batch();
    const HEM = 0.1;
    b.add(m.shorts, loft([...body.filter((r) => r[0] < 0.2)].map((r) => ring(r)), { seg: 14 }));
    b.add(m.jersey, loft([slice(HEM), ...body.filter((r) => r[0] > HEM)].map((r) => ring(r, 0.005)), { seg: 14, repeat: [6, 4] }));
    b.add(m.seam, over(HEM - 0.01, HEM + 0.025, 0.009));
    // three pockets across the small of the back, a darker panel down each side
    const [l, r] = [Math.PI * 0.23, Math.PI * 0.77];
    b.add(m.seam, over(0.13, 0.33, 0.011, [l, r], 8));
    b.add(m.trim, over(0.32, 0.342, 0.013, [l, r], 8));
    for (const at of [0.41, 0.59]) b.add(m.shorts, over(0.13, 0.325, 0.013, [Math.PI * at - 0.02, Math.PI * at + 0.02], 1));
    if (m.design === 'band') {
      for (const c of [0, Math.PI]) b.add(m.seam, loft([0.13, 0.26, 0.44, 0.62, 0.78].map((t) => ring(slice(t), 0.008)), { arc: [c - 0.3, c + 0.3], seg: 2 }));
      b.add(m.trim, over(0.56, 0.64, 0.011));
      b.add(m.seam, over(0.66, 0.69, 0.011));
    }
    b.add(m.trim, over(0.995, 1.04, 0.01, undefined, 12));
    b.limb(m.skin, shoulder.clone().addScaledVector(u, -0.02), shoulder.clone().add(v(0, 0.125, 0.085)), [[0, 0.056], [0.4, 0.048], [1, 0.047]], 10);

    for (const side of [-1, 1]) {
      const sh = shoulder.clone().add(m.tt ? v(side * 0.145, -0.03, -0.02) : v(side * 0.15, -0.035, -0.015));
      // road bike: a relaxed bend at the elbow, hands on the hoods; TT bike: forearms on the pads
      const el = m.tt ? v(side * 0.105, 0.985, 0.425) : v(side * 0.2, 1.085, 0.305);
      const hand = m.tt ? v(side * 0.056, 0.975, 0.7) : v(side * 0.206, 0.957, 0.535);
      b.limb(m.jersey, sh, el, [[-0.17, 0.03], [-0.1, 0.05], [0.06, 0.059], [0.35, 0.054], [0.7, 0.047]], 10, [2, 2]);
      b.limb(m.trim, sh, el, [[0.62, 0.0505], [0.71, 0.0488]], 10);
      b.limb(m.skin, sh, el, [[0.66, 0.041], [0.88, 0.038], [1.02, 0.037], [1.09, 0.024]], 9);
      b.limb(m.skin, el, hand, [[-0.09, 0.024], [0, 0.037], [0.25, 0.04], [0.6, 0.032], [0.9, 0.025]], 9);
      // gloves, with the fingers curled round the hood or the extension
      b.limb(m.black, el, hand, [[0.8, 0.028], [0.88, 0.029], [0.96, 0.034], [1.12, 0.036], [1.2, 0.024]], 9);
      const grip = m.tt ? v(side * 0.054, 0.955, 0.735) : v(side * 0.206, 0.925, 0.575);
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
    // a plain, faceless head
    b.at(m.skin, new THREE.SphereGeometry(0.1, 12, 9).scale(0.9, 1.08, 1), p(0, -0.005, 0));
    this.buildHair(b, m.hair, m.look.hairStyle, p);
    if (m.look.glasses === 'shades') {
      // a wraparound lens
      b.add(m.black, new THREE.CylinderGeometry(0.099, 0.094, 0.046, 12, 1, false, -1.25, 2.5).translate(0, 0.012, 0.008).applyMatrix4(new THREE.Matrix4().setPosition(at)));
      for (const x of [-1, 1]) b.box(m.trim, p(x * 0.091, 0.022, 0.005), 0.008, 0.012, 0.07);
    }

    const { head } = m.look;
    if (head === 'aero' || head === 'aeroGold') {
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
      b.add(golden ? m.gold : m.kit, loft(shell.map(([z, y, w, h]) => ring(z, y, w, h, 0.34)), { seg: 16 }));
      b.add(golden ? m.white : m.trim, loft(shell.slice(1, -1).map(([z, y, w, h]) => ring(z, y, w * 0.2, h + 0.004, 0)), { seg: 10 }));
      for (const x of [-1, 1]) {
        b.box(m.black, p(x * 0.045, 0.098, 0.074), 0.016, 0.014, 0.06, 0.75, 0, -x * 0.42);
        b.box(m.black, p(x * 0.052, 0.082, -0.15), 0.014, 0.012, 0.055, -0.42, x * 0.35, -x * 0.7);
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

  /** Let the head hang forward by this much (radians), or lift it if negative. */
  nod(angle: number) {
    this.head.rotation.x = angle;
  }

  update(dt: number, cadence: number, speed: number) {
    this.time += dt;
    this.crank += (cadence / 60) * Math.PI * 2 * dt;
    this.wheelSpin += (speed / 0.34) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    this.crankset.rotation.x = this.crank;
    // a gentle bob with the pedal stroke
    this.torso.position.y = Math.sin(this.crank * 2) * 0.006 * Math.min(1, cadence / 60);
    if (this.glow) this.glow.scale.setScalar(2.4 * (1 + Math.sin(this.time * 2.5) * 0.05));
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
    for (const leg of this.legs) {
      const a = this.crank + (leg.side > 0 ? Math.PI : 0);
      const pedal = v(leg.side * 0.118, BB.y + CRANK_R * Math.cos(a), BB.z + CRANK_R * Math.sin(a));
      const hip = v(leg.side * 0.085, this.hipY + this.torso.position.y, -0.2);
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
