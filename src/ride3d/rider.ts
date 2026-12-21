/**
 * The low-poly rider and bike, in the rider's kit colour, with the gear their level has unlocked (the same tiers as
 * the 2D avatar): a helmet, then an aero helmet and deep wheels, shades, a TT bike with a disc wheel, gold trim and a
 * glow. Legs pedal with two-bone IK at the rider's cadence; wheels spin with road speed.
 */
import * as THREE from 'three';
import { unlockedLayers } from '../game/avatarTiers';

const Y = new THREE.Vector3(0, 1, 0);

/** Stretch a unit-height cylinder (or anything) between two points. */
export function placeTube(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(Y, dir.normalize());
  mesh.scale.set(1, len, 1);
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BB = v(0, 0.29, -0.03);
const CRANK_R = 0.17;
const THIGH = 0.46;
const SHIN = 0.48;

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

/** White with red dots, tiled around the torso. */
function polkaTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#e53935';
  for (const [x, y] of [[16, 16], [48, 48]]) {
    g.beginPath();
    g.arc(x, y, 8, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 3);
  return t;
}

/** One wing, spreading towards +x from its root: a curved leading edge and a scalloped, feathered trailing edge. */
function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.25, 0.32, 0.72, 0.36);
  // feather tips along the trailing edge, back towards the root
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

export class RiderModel {
  readonly group = new THREE.Group();
  private crank = 0;
  private wheelSpin = 0;
  private legs: { thigh: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Mesh; side: number }[] = [];
  private wheels: THREE.Group[] = [];
  private cranks: THREE.Mesh[] = [];
  private torso = new THREE.Group();
  private glow: THREE.Sprite | null = null;
  private wings: THREE.Group[] = [];
  private sparkles: THREE.Group | null = null;
  private time = 0;
  /** hips sit lower and further forward on the TT bike */
  private hipY = 0.93;

  /** `plain` leaves out the glow, wings and sparkles (for the ghost) */
  constructor(kitColor: string, level: number, shadows: boolean, plain = false) {
    const has = new Set(unlockedLayers(level));
    if (plain) for (const l of ['aura', 'wings', 'sparkle'] as const) has.delete(l);
    const tt = has.has('ttBike');
    const flat = { flatShading: true };
    const kit = new THREE.MeshLambertMaterial({ color: kitColor, ...flat });
    const kitDark = new THREE.MeshLambertMaterial({ color: new THREE.Color(kitColor).multiplyScalar(0.45), ...flat });
    const shorts = new THREE.MeshLambertMaterial({ color: '#17181d', ...flat });
    const skin = new THREE.MeshLambertMaterial({ color: '#e0ad84', ...flat });
    const frameColor = has.has('goldTrim') ? '#d9b44a' : tt ? '#24262d' : level >= 5 ? '#e9ecf2' : '#9aa1ab';
    const frame = new THREE.MeshLambertMaterial({ color: frameColor, ...flat });
    const black = new THREE.MeshLambertMaterial({ color: '#15161a', ...flat });
    const white = new THREE.MeshLambertMaterial({ color: '#f5f6f8', ...flat });
    const gold = new THREE.MeshLambertMaterial({ color: '#ffd54f', emissive: '#4a3600', ...flat });
    const accent = has.has('goldTrim') ? gold : has.has('polkaDot') ? new THREE.MeshLambertMaterial({ color: '#e53935', ...flat }) : white;

    const add = <T extends THREE.Object3D>(o: T, parent: THREE.Object3D = this.group) => {
      o.traverse((c) => ((c as THREE.Mesh).castShadow = shadows));
      parent.add(o);
      return o;
    };
    const tube = (r: number, m: THREE.Material, rTop = r, parent?: THREE.Object3D) => add(new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, 1, 7), m), parent);

    // wheels: box-section rims on the rookie bike, deep carbon from Rouleur, a rear disc on the TT bike
    const deep = has.has('deepWheels');
    for (const z of [-0.5, 0.5]) {
      const w = new THREE.Group();
      w.add(new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.028, 6, 28), black));
      if (tt && z < 0) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.03, 28), kitDark);
        disc.rotation.x = Math.PI / 2;
        w.add(disc);
      } else {
        // deep rims in the kit colour, gold for Champions and Legends (as in the 2D avatar)
        const rim = has.has('goldTrim') ? gold : kitDark;
        w.add(new THREE.Mesh(new THREE.TorusGeometry(deep ? 0.27 : 0.31, deep ? 0.055 : 0.014, 4, 28), deep ? rim : frame));
        const spokes = deep ? 3 : 8;
        for (let i = 0; i < spokes; i++) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(deep ? 0.03 : 0.008, 0.29, deep ? 0.012 : 0.008), deep ? white : frame);
          s.position.y = 0.145;
          const holder = new THREE.Group();
          holder.add(s);
          holder.rotation.z = (i * Math.PI * 2) / spokes;
          w.add(holder);
        }
      }
      w.rotation.y = Math.PI / 2;
      w.position.set(0, 0.34, z);
      add(w);
      this.wheels.push(w);
    }

    // frame
    const RH = v(0, 0.34, -0.5), ST = v(0, 0.8, -0.2), HT = v(0, 0.8, 0.37), HB = v(0, 0.62, 0.41), FH = v(0, 0.34, 0.5);
    const tubeR = tt ? 0.03 : 0.022;
    for (const [a, b] of [[RH, BB], [RH, ST], [BB, ST], [BB, HB], [ST, HT], [HB, HT], [HB, FH]] as const) placeTube(tube(tubeR, frame), a, b);
    placeTube(tube(0.014, black), v(0, 0.8, 0.37), v(0, 0.88, 0.42)); // stem
    if (tt) {
      // aero extensions instead of drop bars
      for (const x of [-0.06, 0.06]) placeTube(tube(0.012, black), v(x, 0.88, 0.43), v(x, 0.9, 0.68));
    } else placeTube(tube(0.016, black), v(-0.21, 0.88, 0.43), v(0.21, 0.88, 0.43));
    const saddle = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.26), black));
    saddle.position.set(0, 0.86, -0.2);
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.015, 4, 16), has.has('goldTrim') ? gold : black));
    ring.rotation.y = Math.PI / 2;
    ring.position.copy(BB).add(v(0.05, 0, 0));
    for (const side of [-1, 1]) {
      const c = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.03), black));
      c.userData.side = side;
      this.cranks.push(c);
    }

    // body: flatter and lower on the TT bike
    this.group.add(this.torso);
    if (tt) this.hipY = 0.92;
    const shoulder = tt ? v(0, 1.2, 0.32) : v(0, 1.33, 0.2);
    // a slim torso: wider across the shoulders than it is deep (geometry x is across, z front to back)
    // the climber's jersey: red polka dots on a white kit, as in the 2D avatar
    const polka = has.has('polkaDot') && kitColor.toLowerCase() === '#ffffff';
    const jersey = polka ? new THREE.MeshLambertMaterial({ map: polkaTexture(), ...flat }) : kit;
    const torso = add(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.11, 1, 8).scale(1.1, 1, 0.72), jersey), this.torso);
    placeTube(torso, v(0, 0.93, -0.2), shoulder);
    if (!polka) {
      const stripe = add(new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 1, 8).scale(1.1, 1, 0.74), accent), this.torso);
      const mid = v(0, 0.93, -0.2).lerp(shoulder, 0.5);
      placeTube(stripe, mid, mid.clone().add(new THREE.Vector3().subVectors(shoulder, mid).setLength(0.05)));
    }
    const headPos = shoulder.clone().add(v(0, 0.14, 0.11));
    const head = add(new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skin), this.torso);
    head.position.copy(headPos);
    if (has.has('aeroHelmet')) {
      // teardrop: a stretched sphere with a tail
      const helmet = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), has.has('goldTrim') ? gold : kit), this.torso);
      helmet.scale.set(1, 0.85, 1.45);
      helmet.position.copy(headPos).add(v(0, 0.035, -0.06));
      helmet.rotation.x = 0.25;
    } else if (has.has('helmet')) {
      const helmet = add(new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), kit), this.torso);
      helmet.position.copy(headPos).add(v(0, 0.02, -0.02));
      helmet.rotation.x = 0.35;
    } else {
      // a cotton cap
      const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), white), this.torso);
      cap.position.copy(headPos).add(v(0, 0.01, 0));
    }
    if (has.has('sunglasses')) {
      const shades = add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.04), black), this.torso);
      shades.position.copy(headPos).add(v(0, 0, 0.09));
    }
    for (const side of [-1, 1]) {
      const sh = shoulder.clone().add(v(side * 0.15, -0.02, -0.01));
      const hand = tt ? v(side * 0.06, 0.92, 0.62) : v(side * 0.2, 0.89, 0.43);
      // road bike: the elbow sits in line between shoulder and hand, dropped a little down and back for a relaxed
      // bend (not flared out); on the TT bike the forearms rest on the pads
      const el = tt ? v(side * 0.09, 0.98, 0.45) : v(side * 0.17, 1.08, 0.275);
      placeTube(add(new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.042, 1, 6), kit), this.torso), sh, el);
      placeTube(add(new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.034, 1, 6), skin), this.torso), el, hand);
    }
    for (const side of [-1, 1]) {
      const thigh = tube(0.058, shorts, 0.064);
      const shin = tube(0.037, skin, 0.047);
      const foot = add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.2), white));
      this.legs.push({ thigh, shin, foot, side });
    }

    // Champions and Legends glow: a soft halo that fades out at its edge (orange for a Legend's flames)
    if (has.has('aura')) {
      this.glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: haloTexture(), color: has.has('flames') ? '#ff7043' : '#ffd54f', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      this.glow.scale.setScalar(2.4);
      this.glow.position.set(0, 0.9, 0);
      this.group.add(this.glow);
    }

    // Legends: feathered wings on the back, gently beating, and sparkles drifting around
    if (has.has('wings')) {
      const wingMat = new THREE.MeshLambertMaterial({ color: '#fff6e0', emissive: '#8a6a2a', side: THREE.DoubleSide, ...flat });
      const root = shoulder.clone().lerp(v(0, 0.93, -0.2), 0.3).add(v(0, 0.02, -0.12));
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.copy(root).add(v(side * 0.08, 0, 0));
        const wing = new THREE.Mesh(wingGeometry(), wingMat);
        wing.scale.set(side * 1.25, 1.25, 1.25);
        // swept back and up, angled with the rider's lean
        wing.rotation.x = tt ? -0.9 : -0.55;
        pivot.add(wing);
        pivot.userData.side = side;
        add(pivot, this.torso);
        this.wings.push(pivot);
      }
    }
    if (has.has('sparkle')) {
      this.sparkles = new THREE.Group();
      const sparkMat = new THREE.MeshBasicMaterial({ color: '#fffde7', fog: false });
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

  update(dt: number, cadence: number, speed: number) {
    this.time += dt;
    this.crank += (cadence / 60) * Math.PI * 2 * dt;
    this.wheelSpin += (speed / 0.34) * dt;
    for (const w of this.wheels) w.rotation.x = -this.wheelSpin;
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
      const pedal = v(leg.side * 0.12, BB.y + CRANK_R * Math.cos(a), BB.z + CRANK_R * Math.sin(a));
      const hip = v(leg.side * 0.1, this.hipY + this.torso.position.y, -0.2);
      const foot = pedal.clone().add(v(0, 0.05, -0.02));
      // two-bone IK in the side plane, knee forward
      const dz = foot.z - hip.z;
      const dy = foot.y - hip.y;
      const D = Math.min(THIGH + SHIN - 0.001, Math.hypot(dz, dy));
      const ang = Math.acos((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D));
      const base = Math.atan2(dy, dz);
      const k1 = base + ang;
      const k2 = base - ang;
      const t = hip.z + THIGH * Math.cos(k1) > hip.z + THIGH * Math.cos(k2) ? k1 : k2;
      const knee = v(leg.side * 0.11, hip.y + THIGH * Math.sin(t), hip.z + THIGH * Math.cos(t));
      placeTube(leg.thigh, hip, knee);
      placeTube(leg.shin, knee, foot);
      leg.foot.position.copy(pedal).add(v(0, 0.02, 0.02));
      const crank = this.cranks[leg.side > 0 ? 1 : 0];
      crank.position.set(leg.side * 0.09, BB.y + (CRANK_R / 2) * Math.cos(a), BB.z + (CRANK_R / 2) * Math.sin(a));
      crank.rotation.x = -a;
    }
  }
}
