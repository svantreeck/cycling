/** Lamps, lit windows and other things that shine: painted as usual, and brighter than white when the effects (effects.ts) can make them glow. */
import * as THREE from 'three/webgpu';

/** With the effects on, the brightest channel of a light's color is drawn this bright (1 = white): what's past white glows. */
const LAMP = 1.7;
/** lit windows and shop fronts, which are so much bigger that they'd drown the street in light at that */
export const WINDOW = 1.04;

/** Something whose light falls on what's round it (lampLight.ts). */
export interface Lamp {
  at: THREE.Vector3;
  /** of the light: purer than the lamp, or red and gold would both look orange on the road */
  color: THREE.ColorRepresentation;
  /** the rider is lit up, and has a shadow, this far from it (m) */
  reach: number;
  /** the light on what's under it goes this far out (m) */
  pool: number;
  /** how bright that is: 1 is a lamppost's */
  strong?: number;
}
/** what kind of light it is, wherever that comes from */
export type Light = Omit<Lamp, 'at'>;

export const LAMPPOST: Light = { color: '#ffdb9c', reach: 16, pool: 10 };
/** a small one, by a door or on a cart */
export const LANTERN: Light = { color: '#ffcf80', reach: 10, pool: 4 };
export const FIRE: Light = { color: '#ff9a3c', reach: 14, pool: 7, strong: 1.5 };

/** Turn a color up to the brightness of a light. */
export const shine = (c: THREE.Color, to = LAMP) => c.multiplyScalar(to / Math.max(c.r, c.g, c.b, 0.01));

/** The color for something that's as bright as a lamp to glow only so much of what it would, 0…1. */
export function dimmed(color: THREE.ColorRepresentation, glow: number) {
  const c = new THREE.Color(color);
  // only what's past white glows
  const peak = LAMP * Math.max(c.r, c.g, c.b);
  return peak > 1 ? c.multiplyScalar((1 + (peak - 1) * glow) / peak) : c;
}

/** Mark a material as a light, as bright as a lamp unless told otherwise. */
export function asLight(mat: THREE.MeshBasicMaterial, bright = LAMP) {
  mat.userData.painted = mat.color.clone();
  mat.userData.bright = bright;
  return mat;
}

/** Make everything marked as a light shine, or put it back as painted. */
export function setLights(scene: THREE.Object3D, on: boolean) {
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      const painted = m.userData.painted as THREE.Color | undefined;
      if (!painted) continue;
      const { color } = m as THREE.MeshBasicMaterial;
      color.copy(painted);
      if (on) shine(color, m.userData.bright as number);
    }
  });
}
