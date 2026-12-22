let known: boolean | undefined;

/** Can this device draw in 3D? Asked once: every try takes one of the few WebGL canvases a page can have. */
export function hasWebGL() {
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
