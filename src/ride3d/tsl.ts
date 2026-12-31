/**
 * three.js's language for shaders (TSL), without its types: they follow every number through every sum, which takes
 * TypeScript minutes and still needs telling what things are.
 */
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

/** some value in a shader */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Val = any;

export const {
  abs, acos, array, asin, attribute, Break, bool, cameraPosition, ceil, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, clamp, cos, cross, degrees, dFdx, dFdy, diffuseColor, Discard, distance, dot, exp, faceDirection, float, floor, Fn, fog, fract, frontFacing, getViewPosition,
  fwidth, If, instanceIndex, int, inverseSqrt, ivec2, length, log2, Loop, mat3, mat4, materialReference, max, min, mix, mod, modelNormalMatrix, normalFlat, normalize, normalLocal, normalViewGeometry, normalWorld, outputStruct, perspectiveDepthToViewZ, positionGeometry, positionLocal, positionView, positionWorld, pow, property, reflect,
  referenceAttribute, renderGroup, screenCoordinate, screenSize, screenUV, select, shadowPositionWorld, sharedUniformGroup, sign, sin, smoothstep, sRGBTransferEOTF, sRGBTransferOETF, sqrt, step, storage, texture, texture3D, textureSize, transformNormalToView, uint, uintBitsToFloat, uniform, uniformArray, unpackSnorm4x8, unpackUnorm4x8, uv, varying, varyingProperty, vec2, vec3, vec4, vertexIndex,
} = TSL as unknown as Record<string, Val>;

// three.js's sprites look these up by number, which fastArrays.ts takes away
export const { modelWorldMatrix } = TSL as unknown as Record<string, Val>;
for (const i of [0, 1]) modelWorldMatrix[i] = modelWorldMatrix.element(i);

/** the highlights in the light that leaves something, as three.js calls them in its lights */
export const totalSpecular: Val = TSL.property('vec3', 'totalSpecular');

/**
 * A number (or a few) that changes while riding, and is the same for everything in a picture. Those are looked at once for
 * each picture. Any others are taken not to change in what keeps still (scenery.ts).
 */
export const shared = (value: unknown, type?: string): Val => uniform(value, type).setGroup(renderGroup);
/** and a list of them */
export const sharedList = (values: unknown[], type: string): Val => uniformArray(values, type).setGroup(renderGroup);

/**
 * A `varying` that never goes past what a shape's corners say. Where edges are smoothed as they're drawn, a pixel that the
 * shape only touches is worked out for the middle of the pixel, which can lie past its edge: far off, on what's seen all but
 * from the side, by so much that a color comes out a thousand times too bright. This goes by a spot in there that it covers.
 */
export const fromCorners = (v: Val): Val => varying(v).setInterpolation('perspective', 'centroid');

/** a color that never changes, as light */
export const paint = (c: THREE.ColorRepresentation) => {
  const { r, g, b } = new THREE.Color(c);
  return vec3(r, g, b);
};

/** v times a matrix of two columns, (a, b) and (c, d) */
export const turned = (v: Val, a: number, b: number, c: number, d: number): Val => vec2(v.x.mul(a).add(v.y.mul(c)), v.x.mul(b).add(v.y.mul(d)));

/** a different number for each pixel, 0…1, spread evenly over any few that lie together */
export const speckle = (): Val => fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));

/** The cosine and sine of an angle that differs from pixel to pixel, for `onDisc`: worked out once, whatever asks for it. */
export const pixelTurn: Val = Fn(() => {
  const angle = speckle().mul(2 * Math.PI).toVar();
  return vec2(cos(angle), sin(angle));
})
  .once()()
  .toVar('pixelTurn');

/** So many spots spread evenly over a disc 1 wide from its middle, turned by `turn`: where to look for a soft shadow. A few will do, as the pixels next to it look elsewhere. */
export const onDisc = (count: number, turn: Val): Val[] =>
  Array.from({ length: count }, (_, i) => {
    const out = Math.sqrt((i + 0.5) / count);
    const [x, y] = [out * Math.cos(i * 2.399963229728653), out * Math.sin(i * 2.399963229728653)];
    return vec2(x, y).mul(turn.x).add(vec2(-y, x).mul(turn.y));
  });
