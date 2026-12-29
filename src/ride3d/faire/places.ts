/** Where the stalls of the faire are, and which way they look (land.ts has the rest of it). */
import type { STALLS } from './market';

export const STANDS: { of: keyof typeof STALLS; a: number; l: number; way: number }[] = [
  { of: 'potter', a: 53.5, l: 47, way: -0.22 },
  { of: 'baker', a: 62, l: 47.4, way: -0.12 },
  { of: 'weaver', a: 69.6, l: 47.2, way: -0.05 },
  { of: 'fruit', a: 76.8, l: 46.8, way: -0.12 },
  { of: 'smith', a: 112.5, l: 47, way: -0.2 },
  { of: 'mead', a: 121.5, l: 47, way: -0.1 },
  { of: 'bowyer', a: 163, l: 43.6, way: -0.4 },
];
/** the fortune teller's tent */
export const FORTUNES = { a: 43.4, l: 49.6, way: -0.5 };
