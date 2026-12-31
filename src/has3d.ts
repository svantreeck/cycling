/**
 * Can this device draw in 3D? That takes WebGPU, which iPhones and iPads have since iOS 26. A browser can have it and
 * still find no graphics card to draw with: it only says so when asked, which this does as the app starts.
 */
const gpu = typeof navigator === 'undefined' ? undefined : (navigator.gpu as GPU | undefined);
let able = !!gpu;
gpu?.requestAdapter().then(
  (card) => (able = !!card),
  () => (able = false),
);

export const has3D = () => able;
