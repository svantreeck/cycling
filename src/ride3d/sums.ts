/**
 * For tests: as much of three.js's language for shaders (tsl.ts) as they need, with plain numbers, so that what a shader works
 * out for a pixel can be looked at. Use it with `vi.mock('./tsl', async (real) => ({ ...(await real<object>()), ...(await import('./sums')) }))`.
 */
import * as THREE from 'three/webgpu';

type Num = number | Sum;
const numbers = (a: Num) => (a instanceof Sum ? a.v : [a]);
/** `f` of a few numbers, or of each part of a few lists of them */
const each =
  (f: (...n: number[]) => number) =>
  (...of: Num[]) => {
    const all = of.map(numbers);
    return new Sum(Array.from({ length: Math.max(...all.map((l) => l.length)) }, (_, i) => f(...all.map((l) => l[l.length > 1 ? i : 0]))));
  };

export const abs = each(Math.abs);
export const clamp = each((x, from, to) => Math.min(to, Math.max(from, x)));
export const fract = each((x) => x - Math.floor(x));
export const max = each(Math.max);
export const min = each(Math.min);
export const mix = each((a, b, much) => a + (b - a) * much);
export const pow = each(Math.pow);
const [plus, minus, times, by] = [each((a, b) => a + b), each((a, b) => a - b), each((a, b) => a * b), each((a, b) => a / b)];

/** A number or a few, and for what a shape's corners say: how much more each is from one pixel to the next. */
class Sum {
  constructor(
    public v: number[],
    readonly more: number[] = [],
  ) {}
  add = (b: Num) => plus(this, b);
  sub = (b: Num) => minus(this, b);
  mul = (b: Num) => times(this, b);
  div = (b: Num) => by(this, b);
  oneMinus = () => minus(1, this);
  toVar = () => new Sum([...this.v], this.more);
  assign = (b: Num) => void (this.v = this.v.map((_, i) => numbers(b)[numbers(b).length > 1 ? i : 0]));
  addAssign = (b: Num) => this.assign(this.add(b));
  mulAssign = (b: Num) => this.assign(this.mul(b));
  private at = (i: number) => new Sum([this.v[i]], [this.more[i]]);
  get x() {
    return this.at(0);
  }
  get y() {
    return this.at(1);
  }
  get z() {
    return this.at(2);
  }
  get w() {
    return this.at(3);
  }
  get r() {
    return this.at(0);
  }
  get rgb() {
    return new Sum(this.v.slice(0, 3));
  }
}

const some = (n: number) => (...of: Num[]) => {
  const all = of.flatMap(numbers);
  return new Sum(all.length > 1 ? all : Array<number>(n).fill(all[0]));
};
export const [float, vec2, vec3, vec4] = [1, 2, 3, 4].map(some);
export const int = (n: number) => n;
export const fwidth = (a: Sum) => new Sum(a.more.map(Math.abs));
export const Loop = ({ end }: { end: number }, f: (at: { i: number }) => void) => {
  for (let i = 0; i < end; i++) f({ i });
};
export const paint = (c: THREE.ColorRepresentation) => new Sum(new THREE.Color(c).toArray());

/** numbers that change while riding */
export const shared = (value: THREE.Vector4) => {
  const now = () => new Sum(value.toArray());
  return { value, get x() { return now().x; }, get y() { return now().y; }, get z() { return now().z; }, get w() { return now().w; } };
};
export const sharedList = (values: THREE.Vector4[]) => ({ element: (i: number) => new Sum(values[i].toArray()) });

/** The pixel it's all worked out for: what the shape says there, and how much more that is at the next one; and what each picture is like, wherever it's looked at. */
export const pixel = { says: {} as Record<string, { v: number[]; more: number[] }>, picture: [0, 0, 0, 1] };
export const attribute = (name: string) => new Sum(pixel.says[name].v, pixel.says[name].more);
export const varying = (a: Sum) => a;
export const texture = () => new Sum(pixel.picture);
/** and what comes out */
export const diffuseColor = new Sum([1, 1, 1, 1]);
