/** Smooth steps: what the routes' gradients are drawn with. */

/** 0 up to x = 0, 1 from x = 1, easing in and out between */
export const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** 1 between a and b, easing in and out over w meters. */
export const plateau = (d: number, a: number, b: number, w: number) => smooth((d - a) / w) * (1 - smooth((d - (b - w)) / w));
export const bump = (d: number, c: number, w: number) => Math.exp(-(((d - c) / w) ** 2));
