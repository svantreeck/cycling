/**
 * What the wind turns: a windmill's sails and a wind turbine's blades, both facing +z, into the wind. Whichever way one
 * turns, its strong, narrow edge goes first: a windmill's beams with the boards nailed along them, and the cloth behind.
 */
import * as THREE from 'three/webgpu';
import { ofCloth } from './cloth';
import type { Kit } from './kit';

/** Which way each turns, seen from the front: old windmills counterclockwise (1), wind turbines clockwise (-1). */
export const TURNS = { windmill: 1, turbine: -1 } as const;

/** how far a sail is turned about its beam, its boards into the wind and its cloth away from it (radians) */
const PITCH = 0.16;
/** a piece of a sail that points up: `x` from the beam (minus goes first), from `y` up */
const piece = (x: number, y: number, w: number, h: number, thick: number) => new THREE.BoxGeometry(w, h, thick).translate(x, y + h / 2, 0).rotateY(PITCH);
const BEAM = piece(0, 0, 0.28, 10, 0.22);
const BOARDS = piece(-0.3, 1.6, 0.34, 8, 0.14);
const CLOTH = piece(0.99, 1.6, 1.7, 8, 0.08);
/** the lattice the cloth is spread on: bars from the beam back, none over the boards, and a lath along their ends */
const BARS = [0, 1, 2, 3].map((i) => piece(1.04, 2 + i * 2, 1.8, 0.1, 0.13));
const LATH = piece(1.85, 1.6, 0.1, 8, 0.1);

/** A windmill's four sails, on an axle from its cap. Its wood has the cloth's picture too, whose folds run along the beams like grain: so it's all drawn at once. */
export function sails(k: Kit) {
  ofCloth(k, '#3d3340', new THREE.CylinderGeometry(0.45, 0.45, 2, 8), { z: -0.2, rx: Math.PI / 2 });
  k.push(0, 0, 0.5);
  for (let i = 0; i < 4; i++) {
    const at = { rz: (i * Math.PI) / 2 };
    // the boards are the beam's color, so that the two are plainly one front edge with the cloth behind it
    for (const g of [BEAM, BOARDS, LATH, ...BARS]) ofCloth(k, '#5a4636', g, at);
    ofCloth(k, '#efe6cf', CLOTH, at);
  }
  k.pop();
}

/** a wind turbine's blade, 1 m long up y: round at its root, widest a fifth of the way out, turning flatter to the tip */
const BLADE = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 12).translate(0, 0.5, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, u, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const wide = u < 0.2 ? 0.9 + 6 * u : 2.1 * (1 - ((u - 0.2) / 0.8) ** 1.1 * 0.86);
    const thick = u < 0.05 ? 0.9 : 0.62 * (1 - u * 0.8);
    const turn = 0.5 * (1 - u) ** 2;
    const [a, b] = [(x - (u > 0.05 ? 0.2 : 0)) * wide, z * thick];
    p.setXYZ(i, a * Math.cos(turn) - b * Math.sin(turn), u, a * Math.sin(turn) + b * Math.cos(turn));
  }
  return g;
})();

/** A wind turbine's three blades and the nose they're on. */
export function blades(k: Kit) {
  k.add(new THREE.SphereGeometry(0.5, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), '#e3e7ea', { z: 0.2, sx: 2, sy: 2, sz: 3 });
  for (let i = 0; i < 3; i++) k.add(BLADE, (_x, up) => (up > 0.84 && up < 0.93 ? '#d23a30' : '#f4f6f8'), { z: 0.5, rz: (i * Math.PI * 2) / 3, sx: 1, sy: 28.5, sz: 1 });
}
