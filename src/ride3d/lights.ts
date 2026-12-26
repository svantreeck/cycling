/** Lamps, lit windows and other things that shine: painted as usual, and brighter than white when the effects (effects.ts) can make them glow. */
import * as THREE from 'three/webgpu';

/** With the effects on, the brightest channel of a light's color is drawn this bright (1 = white): what's past white glows. */
const LAMP = 1.7;
/** lit windows and shop fronts, which are so much bigger that they'd drown the street in light at that */
export const WINDOW = 1.04;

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
