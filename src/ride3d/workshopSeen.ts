/** What the picture of the workshop shows, and from where, as a note to keep with it: it's out of date when this has changed. */
import { PORTRAIT_CAMERA as CAMERA } from './portrait';
import code from './workshop.ts?raw';
import { WORKSHOP } from './workshopView';

/** What code comes to, whatever its comments say and however it's laid out. */
function sumOf(code: string) {
  const bare = code.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').replace(/\s+/g, '');
  let sum = 0;
  for (let i = 0; i < bare.length; i++) sum = (Math.imul(sum, 31) + bare.charCodeAt(i)) | 0;
  return sum;
}

export const workshopSeen = () => ({
  workshop: sumOf(code),
  picture: WORKSHOP,
  camera: { at: CAMERA.at.toArray(), from: CAMERA.from.toArray().map((x) => +x.toFixed(4)), distance: CAMERA.distance, half: CAMERA.half },
});
