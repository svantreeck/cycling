/**
 * Dev only (build/pictures.mjs, not part of the build): takes the picture of the workshop that's behind the rider in the
 * garage. Nothing ever moves in it, so it needn't be drawn with them thirty times a second, and it's there before they are.
 */
import '../fastArrays';
import * as THREE from 'three/webgpu';
import { Picture } from './picture';
import { PORTRAIT_CAMERA as CAMERA } from './portrait';
import { sendNote, sendPicture, taking } from './taking';
import { workshop } from './workshop';
import { workshopSeen } from './workshopSeen';
import { WORKSHOP } from './workshopView';

/** pixels for each point of the design. It's drawn this many times as big, and made smaller: that's finer */
const SHARP = 1.5;
const FINER = 2;
const QUALITY = 0.8;

function pose() {
  const scene = new THREE.Scene();
  // the light the riders are in
  const [key, rim] = [new THREE.DirectionalLight('#fff1da', 2.3), new THREE.DirectionalLight('#b9c8ff', 1.5)];
  key.position.set(-4, 6, 5);
  rim.position.set(3, 3, -5);
  const room = workshop();
  room.rotation.y = Math.atan2(CAMERA.from.x, CAMERA.from.z);
  scene.add(new THREE.HemisphereLight('#e6e9ff', '#6b5a78', 1.3), key, rim, room);

  // the rider's middle is the middle of a view of the same shape, of which the picture is the upper part
  const { width, height, up, rider } = WORKSHOP;
  const tall = 2 * (height - up);
  const wide = (tall * width) / height;
  const camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan((CAMERA.half * tall) / rider / CAMERA.distance)), 1, 1, 20);
  camera.position.copy(CAMERA.at).addScaledVector(CAMERA.from, CAMERA.distance);
  camera.lookAt(CAMERA.at);
  camera.setViewOffset(wide, tall, (wide - width) / 2, 0, width, height);
  return { scene, camera };
}

await taking(async () => {
  const canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.width = WORKSHOP.width * SHARP * FINER;
  canvas.height = WORKSHOP.height * SHARP * FINER;
  await new Picture(canvas, pose).draw();
  const out = new OffscreenCanvas(canvas.width / FINER, canvas.height / FINER);
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, out.width, out.height);
  await sendPicture('workshop', out, QUALITY);
  await sendNote('seen', workshopSeen());
});
