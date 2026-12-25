let known: boolean | undefined;

/**
 * Can this device draw in 3D? Whatever has WebGPU has WebGL 2 too, which is what's drawn with where there's none. Asked
 * once: every try takes one of the few WebGL canvases a page can have.
 */
export function has3D() {
  if (known !== undefined) return known;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    known = !!gl;
  } catch {
    known = false;
  }
  return known;
}
