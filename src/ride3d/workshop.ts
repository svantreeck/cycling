/** The workshop behind the rider in the garage: a bench with tools, wheels on the wall and a window on the hills. */
import * as THREE from 'three/webgpu';
import { Batch, v } from './riderParts';

/** how far behind the rider the wall is (m): a trail has to fit when they're turned round */
const WALL_Z = -2.75;

function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** dusk over the hills, like the app's own background */
const view = () =>
  painted(256, 256, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    for (const [at, c] of [[0, '#2a2560'], [0.45, '#8a4a8c'], [0.72, '#f08a5d'], [1, '#ffd08a']] as const) sky.addColorStop(at, c);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe9b0';
    g.beginPath();
    g.arc(168, 172, 17, 0, Math.PI * 2);
    g.fill();
    for (const [c, line] of [['#6d4a86', [176, 128, 158, 112, 150, 122, 178]], ['#43306a', [206, 170, 196, 162, 200, 176, 204]], ['#231d45', [232, 216, 226, 204, 222, 214, 228]]] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      line.forEach((y, i) => g.lineTo((i / (line.length - 1)) * w, y));
      g.lineTo(w, h);
      g.fill();
    }
  });

const planks = () => {
  const t = painted(256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = ['#5a4032', '#523a2e', '#604636', '#4d372b'][i % 4];
      g.fillRect(0, (i * h) / 8, w, h / 8);
      g.fillStyle = '#35251d';
      g.fillRect(0, (i * h) / 8, w, 2);
      g.fillRect((i * 97) % w, (i * h) / 8, 2, h / 8);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 5);
  t.anisotropy = 4;
  return t;
};

/** lamplight on the wall */
const pool = () =>
  painted(128, 128, (g) => {
    const light = g.createRadialGradient(64, 40, 0, 64, 64, 64);
    light.addColorStop(0, 'rgba(255, 206, 140, 0.55)');
    light.addColorStop(1, 'rgba(255, 190, 120, 0)');
    g.fillStyle = light;
    g.fillRect(0, 0, 128, 128);
  });

/** Its +z faces the viewer, with the rider's wheels at the origin. */
export function workshop(): THREE.Group {
  const flat = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const [wood, dark, steel, red, cream, black, board, teal] = ['#8a5e3c', '#4a3226', '#8b929c', '#b8433a', '#d8c7a4', '#1c1b22', '#6b4d38', '#2f8c86'].map(flat);
  const b = new Batch();
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rz = 0) => b.box(m, v(x, y, z), w, h, d, 0, 0, rz);
  const back = WALL_Z;

  // the wall, with boards along the bottom, and the floor
  box(flat('#3d3152'), 0, 1.5, back - 0.05, 9, 3, 0.1);
  box(flat('#2e2540'), 0, 0.24, back + 0.015, 9, 0.48, 0.03);
  box(wood, 0, 0.49, back + 0.025, 9, 0.03, 0.05);
  b.add(new THREE.MeshLambertMaterial({ map: planks() }), new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, -0.002, 0));
  // a round mat for the rider to turn on
  b.add(flat('#332a45'), new THREE.CircleGeometry(1.12, 40).rotateX(-Math.PI / 2).translate(0, -0.001, 0));
  b.add(flat('#c79a3f'), new THREE.RingGeometry(1.08, 1.12, 40).rotateX(-Math.PI / 2).translate(0, 0, 0));

  // a bench, with a vise, a toolbox and a few cans
  box(wood, -1.5, 0.6, back + 0.28, 1.5, 0.05, 0.5);
  for (const x of [-2.18, -0.82]) for (const z of [0.09, 0.47]) box(dark, x, 0.29, back + z, 0.06, 0.58, 0.06);
  box(dark, -1.5, 0.2, back + 0.28, 1.4, 0.03, 0.42);
  box(red, -1.2, 0.7, back + 0.26, 0.34, 0.15, 0.17);
  box(steel, -1.2, 0.79, back + 0.26, 0.16, 0.03, 0.03);
  box(cream, -1.55, 0.29, back + 0.28, 0.3, 0.16, 0.26);
  box(teal, -1.15, 0.27, back + 0.28, 0.26, 0.12, 0.26);
  for (const [x, m, h] of [[-1.78, teal, 0.13], [-1.67, cream, 0.1], [-1.56, red, 0.12]] as const) b.tube(m, v(x, 0.625, back + 0.2), v(x, 0.625 + h, back + 0.2), 0.036, { seg: 10 });

  // tools on a board above it
  box(board, -1.42, 1.13, back + 0.02, 1.15, 0.62, 0.03);
  const front = back + 0.05;
  for (const [x, len, m] of [[-1.88, 0.3, steel], [-1.77, 0.26, steel], [-1.67, 0.22, steel]] as const) {
    box(m, x, 1.32 - len / 2, front, 0.022, len, 0.015);
    b.add(m, new THREE.TorusGeometry(0.024, 0.009, 5, 10).translate(x, 1.32, front));
    b.add(m, new THREE.TorusGeometry(0.02, 0.008, 5, 10).translate(x, 1.32 - len, front));
  }
  for (const [x, m] of [[-1.55, red], [-1.47, teal], [-1.39, cream]] as const) {
    box(m, x, 1.29, front, 0.03, 0.11, 0.03);
    box(steel, x, 1.17, front, 0.011, 0.15, 0.011);
  }
  for (const s of [-1, 1]) {
    b.tube(red, v(-1.24 + s * 0.045, 1.0, front), v(-1.24 + s * 0.012, 1.17, front), 0.012);
    b.tube(steel, v(-1.24 + s * 0.012, 1.17, front), v(-1.24 - s * 0.02, 1.27, front), 0.012);
  }
  // a coil of cable, and chainrings
  b.add(black, new THREE.TorusGeometry(0.075, 0.012, 6, 20).translate(-1.02, 1.28, front));
  b.add(steel, new THREE.TorusGeometry(0.07, 0.012, 4, 18).translate(-1.02, 1.03, front));
  b.add(steel, new THREE.TorusGeometry(0.045, 0.01, 4, 14).translate(-1.02, 1.03, front));

  // wheels: one on the wall, one leaning on it
  const wheel = (x: number, y: number, z: number, r: number, rim: THREE.Material) => {
    b.add(black, new THREE.TorusGeometry(r, 0.018, 6, 32).translate(x, y, z));
    b.add(rim, new THREE.TorusGeometry(r - 0.028, 0.012, 5, 32).translate(x, y, z));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      b.tube(steel, v(x, y, z), v(x + Math.cos(a) * (r - 0.03), y + Math.sin(a) * (r - 0.03), z), 0.003, { seg: 4 });
    }
    b.tube(steel, v(x, y, z - 0.03), v(x, y, z + 0.03), 0.02, { seg: 8 });
  };
  wheel(-0.42, 1.2, back + 0.06, 0.27, cream);
  wheel(1.02, 0.31, back + 0.1, 0.29, steel);
  // a floor pump by the window, and a box of spares
  b.tube(teal, v(1.5, 0.02, back + 0.3), v(1.5, 0.42, back + 0.3), 0.026);
  b.tube(steel, v(1.5, 0.42, back + 0.3), v(1.5, 0.52, back + 0.3), 0.009);
  box(black, 1.5, 0.53, back + 0.3, 0.17, 0.026, 0.026);
  box(black, 1.5, 0.012, back + 0.3, 0.2, 0.024, 0.08);
  box(wood, 1.92, 0.15, back + 0.3, 0.42, 0.3, 0.32);

  // the window
  const [wx, wy, ww, wh] = [1.32, 1.22, 1.0, 0.98];
  b.add(new THREE.MeshBasicMaterial({ map: view() }), new THREE.PlaneGeometry(ww, wh).translate(wx, wy, back + 0.012));
  for (const s of [-1, 0, 1]) box(cream, wx + (s * ww) / 2, wy, back + 0.03, s ? 0.05 : 0.026, wh, 0.05);
  for (const s of [-1, 0, 1]) box(cream, wx, wy + (s * wh) / 2, back + 0.03, ww + 0.05, s ? 0.05 : 0.026, 0.05);
  box(wood, wx, wy - wh / 2 - 0.035, back + 0.07, ww + 0.16, 0.035, 0.14);

  const room = new THREE.Group();
  b.build(room);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.4), new THREE.MeshBasicMaterial({ map: pool(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.position.set(-0.5, 1.1, back + 0.004);
  room.add(glow);
  return room;
}
