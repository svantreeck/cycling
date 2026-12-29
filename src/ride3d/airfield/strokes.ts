/** The letters and numbers painted on planes and on the runway, each made of straight strokes. No three.js here. */

/** which strokes each has: across at the top, in the middle and at the bottom, the upper and lower halves of the sides, and N's own */
const STROKES: Record<string, string> = { N: 'INr', 0: 'tlbrLR', 1: 'rR', 2: 'trmLb', 3: 'trmRb', 4: 'lmrR', 5: 'tlmRb', 6: 'tlLbRm', 8: 'tlLbRrm', 9: 'tlmrRb' };
/** half as wide as a letter is, and how thick its strokes are; and from the middle of one to the next: for one 1 high */
const [HALF, THICK, APART] = [0.28, 0.15, 0.82];

/** a stroke's lower and upper ends: how high each is, and from where to where it goes there */
export type Stroke = [v: number, from: number, to: number][];
function strokeOf(s: string, tall: boolean): Stroke {
  if (s === 'N') return [[-0.5, HALF - THICK * 1.15, HALF], [0.5, -HALF, -HALF + THICK * 1.15]];
  const v = { t: 0.5, m: THICK / 2, b: -0.5 + THICK }[s];
  if (v !== undefined) return [[v - THICK, -HALF, HALF], [v, -HALF, HALF]];
  const [from, to] = s === 'r' || s === 'R' ? [HALF - THICK, HALF] : [-HALF, -HALF + THICK];
  const [low, high] = tall ? [-0.5, 0.5] : s === 'l' || s === 'r' ? [-THICK / 2, 0.5] : [-0.5, THICK / 2];
  return [[low, from, to], [high, from, to]];
}

/** All the strokes of a word 1 high, round its middle. */
export const strokesOf = (text: string): Stroke[] =>
  [...text].flatMap((c, i) => {
    const at = (i - (text.length - 1) / 2) * APART;
    return [...STROKES[c]].map((s) => strokeOf(s, c === 'N').map(([v, from, to]): Stroke[number] => [v, at + from, at + to]));
  });
