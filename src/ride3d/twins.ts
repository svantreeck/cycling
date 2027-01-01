/** For tests: shaders that could be one, as all that sets them apart is a number written into them. */

/** Only fractions: whole ones count things, such as what's said of each corner, and can't all be told. What three.js numbers by itself is the same in both already (texts.ts). */
const FRACTION = /(?<![\w.])\d+\.\d+(?:e[-+]?\d+)?/g;

/** Each shader that's the same as one before it but for fractions: which lines differ, and what to do about it. */
export function twins(texts: readonly string[]) {
  const first = new Map<string, string>();
  const found: string[] = [];
  for (const text of new Set(texts)) {
    const but = text.replace(FRACTION, '#');
    const other = first.get(but);
    if (other === undefined) {
      first.set(but, text);
      continue;
    }
    const [a, b] = [other, text].map((t) => t.split('\n'));
    const lines = a.flatMap((line, i) => (line === b[i] ? [] : [`  ${line.trim()}\n  ${b[i].trim()}`]));
    found.push(`Two shaders differ only in the numbers in these lines. Tell them as a uniform or an attribute, so that one does for both (README, "Every new shader"):\n${lines.join('\n')}`);
  }
  return found;
}
