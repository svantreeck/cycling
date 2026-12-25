/**
 * Import this before anything that brings in three.js.
 *
 * three.js gives the values in its shaders getters named 0 to 31, so that you can write `matrix[0]`. Safari's JavaScript
 * engine takes getters named by numbers, on anything others inherit from, as a sign that arrays may have holes with
 * surprises in them, and from then on every array on the page is about four times slower. They're left out,
 * as of what needs them (three.js's sprites, batched meshes and physical materials) we only have sprites, which get
 * theirs back in ride3d/tsl.ts. Write `matrix.element(0)` instead.
 */
const { defineProperties } = Object;

Object.defineProperties = function <T>(to: T, props: PropertyDescriptorMap & ThisType<unknown>): T {
  if (!(props[0]?.get && props[31]?.get && 'xyz' in props)) return defineProperties(to, props);
  // that was the one
  Object.defineProperties = defineProperties;
  return defineProperties(to, Object.fromEntries(Object.entries(props).filter(([name]) => !/^\d+$/.test(name))));
};
