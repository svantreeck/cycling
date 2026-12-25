/**
 * What a rider leaves behind them: ribbons of light, and bits that fly off the back wheel. It's short and low, so from
 * behind it never reaches the road ahead of the rider, where the power blocks are.
 */
import * as THREE from 'three/webgpu';
import type { Gear } from '../game/look';
import { asLight } from './lights';

/** from just behind the saddle to this far back (m) */
const FROM_Z = -0.62;
const LENGTH_M = 1.8;
/** as fast as the trail ever streams by (m/s), and how fast the rider goes when it's all there */
const TOP_MPS = 5;
const FULL_MPS = 4;
const STEPS = 16;

interface Kind {
  ribbons?: { from: string; to: string; count: number; width: number; y: number; wave: number; opacity: number };
  bits?: { colors: string[]; count: number; size: number; shape: 'spark' | 'flake' | 'blob'; y: number; up: number; fall: number; spread: number; lit?: boolean };
}
const KINDS: Record<Exclude<Gear['trail'], 'off'>, Kind> = {
  embers: {
    ribbons: { from: '#ffb03a', to: '#e0301e', count: 2, width: 0.12, y: 0.36, wave: 0.07, opacity: 0.55 },
    bits: { colors: ['#ffd95a', '#ff8a2a', '#ff4a1a'], count: 26, size: 0.022, shape: 'spark', y: 0.3, up: 0.45, fall: 0, spread: 0.2, lit: true },
  },
  confetti: { bits: { colors: ['#ffd23f', '#e84a5f', '#2a9df4', '#36c97c', '#ffffff', '#ff8a3d'], count: 46, size: 0.034, shape: 'flake', y: 0.75, up: 0.5, fall: 1.05, spread: 0.42 } },
  mud: { bits: { colors: ['#5f4128', '#7a5534', '#4a3220'], count: 34, size: 0.026, shape: 'blob', y: 0.3, up: 1.7, fall: 1.95, spread: 0.13 } },
  wind: { ribbons: { from: '#ffffff', to: '#a9d8ff', count: 5, width: 0.028, y: 0.62, wave: 0.03, opacity: 0.8 } },
  aurora: { ribbons: { from: '#5dffb4', to: '#8a5cff', count: 3, width: 0.3, y: 0.6, wave: 0.12, opacity: 0.6 } },
  stars: {
    ribbons: { from: '#7f8bff', to: '#5a2ea6', count: 2, width: 0.22, y: 0.55, wave: 0.09, opacity: 0.4 },
    bits: { colors: ['#ffffff', '#cfe0ff', '#ffe9a8'], count: 42, size: 0.026, shape: 'spark', y: 0.55, up: 0.12, fall: 0.1, spread: 0.36, lit: true },
  },
  light: {
    ribbons: { from: '#fff6d0', to: '#ffb52e', count: 3, width: 0.17, y: 0.55, wave: 0.1, opacity: 0.7 },
    bits: { colors: ['#fff6d0', '#ffd54f'], count: 26, size: 0.022, shape: 'spark', y: 0.55, up: 0.3, fall: 0.1, spread: 0.3, lit: true },
  },
};
const SHAPES = {
  spark: () => new THREE.OctahedronGeometry(1),
  flake: () => new THREE.PlaneGeometry(1.7, 1.1),
  blob: () => new THREE.IcosahedronGeometry(1, 0),
};

/** one color to another along it, with soft edges, gone at its end */
function ribbonPicture(from: string, to: string) {
  const [w, h] = [64, 16];
  const [a, b, c] = [new THREE.Color(from), new THREE.Color(to), new THREE.Color()];
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    const { r, g, b: blue } = c.copy(a).lerp(b, Math.min(1, t * 1.3)).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    for (let j = 0; j < h; j++) {
      const alpha = Math.sin((j / (h - 1)) * Math.PI) * Math.min(1, t * 9) * (1 - t) ** 1.2;
      px.set([r * 255, g * 255, blue * 255, alpha * 255], (j * w + i) * 4);
    }
  }
  const tex = new THREE.DataTexture(px, w, h);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class Trail {
  readonly group = new THREE.Group();
  private kind: Kind;
  private ribbons: THREE.Mesh[] = [];
  private bits?: THREE.InstancedMesh;
  private time = 0;
  /** how far it has streamed (trail lengths) */
  private run = 0;
  /** 0 standing still … 1 at speed */
  private strength = 0;
  private quiet = 1;

  constructor(which: Exclude<Gear['trail'], 'off'>) {
    this.kind = KINDS[which];
    const { ribbons, bits } = this.kind;
    if (ribbons) {
      const mat = new THREE.MeshBasicMaterial({ map: ribbonPicture(ribbons.from, ribbons.to), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
      for (let i = 0; i < ribbons.count; i++) {
        const strip = new THREE.PlaneGeometry(1, 1, STEPS, 1);
        this.add(new THREE.Mesh(strip, mat));
        this.ribbons.push(this.group.children[i] as THREE.Mesh);
      }
    }
    if (bits) {
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
      this.bits = new THREE.InstancedMesh(SHAPES[bits.shape](), bits.lit ? asLight(mat) : mat, bits.count);
      bits.colors.forEach((_, c) => {
        const color = new THREE.Color(bits.colors[c]);
        for (let i = c; i < bits.count; i += bits.colors.length) this.bits!.setColorAt(i, color);
      });
      this.add(this.bits);
    }
    this.update(0, 0);
  }

  /** its shapes change all the time, so they're drawn without checking whether they're in view */
  private add(o: THREE.Object3D) {
    o.frustumCulled = false;
    this.group.add(o);
  }

  /** Less of it, for low graphics. */
  calm() {
    this.quiet = 0.5;
    if (this.bits) this.bits.count = Math.ceil(this.kind.bits!.count / 2);
  }

  /** `speed` in m/s. It fades in as the rider gets going, and out as they stop. */
  update(dt: number, speed: number) {
    this.time += dt;
    this.run += (dt * Math.min(TOP_MPS, speed)) / LENGTH_M;
    const to = Math.min(1, speed / FULL_MPS);
    this.strength += (to - this.strength) * (1 - Math.exp(-dt * 2.5));
    this.group.visible = this.strength > 0.01;
    if (this.group.visible) {
      this.moveRibbons();
      this.moveBits();
    }
  }

  private moveRibbons() {
    const { ribbons: k } = this.kind;
    if (!k) return;
    (this.ribbons[0].material as THREE.MeshBasicMaterial).opacity = k.opacity * this.strength * (0.5 + this.quiet / 2);
    this.ribbons.forEach((mesh, n) => {
      const at = mesh.geometry.getAttribute('position');
      // spread out across the rider and up them, each on its own wave
      const lane = k.count > 1 ? n / (k.count - 1) - 0.5 : 0;
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const phase = this.run * 5 - t * 4.5 + n * 2.1;
        const x = lane * 0.34 + Math.sin(phase) * k.wave * (0.3 + t);
        const y = k.y + (n % 2 ? 0.16 : -0.1) * (k.count > 1 ? 1 : 0) + Math.cos(phase * 0.8) * k.wave * 0.7 * (0.3 + t);
        const z = FROM_Z - t * LENGTH_M;
        // it twists as it goes, so it shows from the side and from behind
        const turn = 0.9 + n * 0.7 + Math.sin(phase * 0.6) * 0.5;
        const [dx, dy] = [(Math.cos(turn) * k.width) / 2, (Math.sin(turn) * k.width) / 2];
        at.setXYZ(i, x + dx, y + dy, z);
        at.setXYZ(i + STEPS + 1, x - dx, y - dy, z);
      }
      at.needsUpdate = true;
    });
  }

  private moveBits() {
    const { bits: k } = this.kind;
    if (!k || !this.bits) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < this.bits.count; i++) {
      // scattered the same way every time
      const [a, b, c] = [12.9, 78.2, 37.7].map((f) => Math.abs(Math.sin((i + 1) * f) * 4375.85) % 1);
      const t = (a + this.run * (0.75 + c * 0.5)) % 1;
      const flutter = k.shape === 'flake' ? Math.sin(this.time * 3 + i) * 0.05 : 0;
      o.position.set((b - 0.5) * k.spread * (0.5 + t * 1.3) + flutter, Math.max(0.03, k.y + (c - 0.5) * k.spread * 0.8 + k.up * (0.5 + c) * t - k.fall * t * t), FROM_Z - t * LENGTH_M);
      o.rotation.set(this.time * (2 + c * 3) + i, this.time * (1 + b * 3) + i * 2, i);
      o.scale.setScalar(k.size * (0.6 + b * 0.8) * this.strength * Math.min(1, t * 8, (1 - t) * 3));
      o.updateMatrix();
      this.bits.setMatrixAt(i, o.matrix);
    }
    this.bits.instanceMatrix.needsUpdate = true;
  }
}
