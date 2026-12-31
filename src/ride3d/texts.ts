/**
 * Shaders that are quick to work out. A graphics card has to do that for each that's new to it, which takes a phone up to
 * half a second. So those that do the same are the same to the letter: three.js hands the card one only once, if the text is
 * the same, but it numbers what's in a text by all that comes up in a material, for its corners as for its pixels, and tells
 * either of all there is, whichever of them asks for it. And there are no matrices in them.
 */
import * as THREE from 'three/webgpu';

/** a number, or a few, that a shader is told */
interface Told {
  name: string;
  nodeUniform: { node: { id: number } };
}
type Stage = 'fragment' | 'vertex' | 'compute';
/** what puts a material's shaders together: these it keeps to itself */
interface Builder {
  /** what each asks for */
  uniforms: Record<Stage, { name: string }[]>;
  /** what they're told together, by how often it changes */
  uniformGroups: Record<string, { uniforms: Told[]; groupNode: { shared: boolean } }>;
  vertexShader: string | null;
  fragmentShader: string | null;
  computeShader: string | null;
  buildCode(): void;
  getUniforms(stage: Stage): string;
  getType(type: string): string;
  isMatrix(type: string): boolean;
  getVectorFromMatrix(type: string): string;
  format(text: string, from: string, to: string): string;
}

/** `nodeVar12` and the like, also where they're part of a name */
const NUMBERED = /\b(node[A-Z][a-z]+|fn)(\d+)(?=\b|_sampler\b|Struct\b)/g;
/** Number them by where they first come up in this text. */
export function renumbered(text: string) {
  const names = new Map<string, string>();
  const next: Record<string, number> = {};
  return text.replace(NUMBERED, (name, kind: string) => {
    let now = names.get(name);
    if (!now) {
      const n = next[kind] ?? 0;
      next[kind] = n + 1;
      names.set(name, (now = kind + n));
    }
    return now;
  });
}

/** Nine digits are all that a graphics card can tell apart. Browsers don't agree on the last few of the sixteen that JavaScript has. */
export const rounded = (text: string) => text.replace(/\b\d+\.\d{8,}(?:e[-+]?\d+)?/g, (n) => String(+(+n).toPrecision(9)));

/** Leave out what the pixels are handed by the corners round them, and never ask for. */
export function handedOver(text: string) {
  return text.replace(/(?<=\bfn main\( )[^]*?(?= \) ->)/, (all) =>
    all.replace(/@location\( \d+ \)(?: @interpolate\([^)]*\))? (\w+) : [\w<>]+(?:,\s*)?/g, (one, name: string) => (text.split(new RegExp(`\\b${name}\\b`)).length > 2 ? one : '')),
  );
}

/**
 * Safari takes a third as long again over a shader that has a matrix anywhere, and twice that if it's one of 3 by 3 that it's
 * told. A list of its columns lies in memory the same, and costs nothing: so that's what they're written as, and multiplied
 * by these.
 */
const COLUMNS: Record<string, string> = { mat3: 'array<vec3<f32>, 3>', mat4: 'array<vec4<f32>, 4>' };
const TIMES: Record<string, string> = {
  mat3_vec3: 'fn mat3_vec3( m : mat3, v : vec3<f32> ) -> vec3<f32> { return m[ 0 ] * v.x + m[ 1 ] * v.y + m[ 2 ] * v.z; }',
  mat4_vec4: 'fn mat4_vec4( m : mat4, v : vec4<f32> ) -> vec4<f32> { return m[ 0 ] * v.x + m[ 1 ] * v.y + m[ 2 ] * v.z + m[ 3 ] * v.w; }',
  vec4_mat4: 'fn vec4_mat4( v : vec4<f32>, m : mat4 ) -> vec4<f32> { return vec4<f32>( dot( v, m[ 0 ] ), dot( v, m[ 1 ] ), dot( v, m[ 2 ] ), dot( v, m[ 3 ] ) ); }',
  mat4_mat4: 'fn mat4_mat4( m : mat4, n : mat4 ) -> mat4 { return mat4( mat4_vec4( m, n[ 0 ] ), mat4_vec4( m, n[ 1 ] ), mat4_vec4( m, n[ 2 ] ), mat4_vec4( m, n[ 3 ] ) ); }',
  // which way things face that this has turned and stretched: three.js turns it inside out and over for that, which comes to the same but for how long they get
  facing_mat3: 'fn facing_mat3( m : mat3 ) -> mat3 { let x = cross( m[ 1 ], m[ 2 ] ); let s = sign( dot( m[ 0 ], x ) ); return mat3( x * s, cross( m[ 2 ], m[ 0 ] ) * s, cross( m[ 0 ], m[ 1 ] ) * s ); }',
};
/** Write these for what's in a shader so far. */
function multiplied(text: string) {
  let out = text.replace(/transpose\( tsl_inverse_mat3\( /g, 'facing_mat3( ( ').replace(/fn tsl_inverse_mat3\([^]*?\n\}\n/, '');
  const uses = (name: string) => out.includes(`${name}( `);
  if (uses('mat4_mat4')) out += `\n${TIMES.mat4_mat4}`;
  for (const [name, how] of Object.entries(TIMES)) if (name !== 'mat4_mat4' && uses(name)) out += `\n${how}`;
  return out.replace(/\bmat([34])\b/g, (name) => COLUMNS[name]);
}
interface Times {
  op: string;
  aNode: Of;
  bNode: Of | null;
}
interface Of {
  getNodeType(b: Builder, output?: string): string;
  build(b: Builder, output: string): string;
}
const product = THREE.OperatorNode.prototype as unknown as Times & Of & { generate(b: Builder, output: string): string };
const { generate } = product;
product.generate = function (b, output) {
  const [m, n] = [this.aNode, this.bNode].map((x) => (this.op === '*' && x?.getNodeType(b)) || '');
  const matrix = [m, n].find((t) => t in COLUMNS);
  if (!matrix || !n) return generate.call(this, b, output);
  const [x, y] = [m, n].map((t) => (t in COLUMNS ? t : b.getVectorFromMatrix(matrix)));
  return b.format(`${x}_${y}( ${this.aNode.build(b, x)}, ${this.bNode!.build(b, y)} )`, this.getNodeType(b, output), output);
};

/** For lists that three.js would put in an order of its own. It's kept with the shader, so it mustn't know of what that was made with, which is a lot. */
function asItIs<T>(this: T[]) {
  return this;
}

/**
 * Have this renderer write its shaders like that. What all of a ride's are told is in the order it first came up, as then
 * they can share it. Any rider may be the first in a portrait, though, and those go by where it comes up in each.
 */
export function sameTexts(renderer: THREE.WebGPURenderer, ride = true) {
  const backend = renderer.backend as unknown as { createNodeBuilder(o: object, r: object): Builder };
  const { createNodeBuilder } = backend;
  /** three.js goes by when something was made, which can be another time in another browser */
  const ranks = new Map<number, number>();
  const rankOf = ({ nodeUniform: { node } }: Told) => ranks.get(node.id) ?? (ranks.set(node.id, ranks.size), ranks.size - 1);
  backend.createNodeBuilder = function (o, r) {
    const b = createNodeBuilder.call(this, o, r);
    const { buildCode, getUniforms, getType } = b;
    b.getType = (type) => (type in COLUMNS ? type : getType.call(b, type));
    b.buildCode = function () {
      const asked = new Set(this.uniforms.fragment?.map((u) => u.name));
      const groups = Object.values(this.uniformGroups);
      // what the pixels ask for comes first, so that they needn't be told of the rest
      for (const { uniforms, groupNode } of groups) {
        const last = (u: Told) => (asked.has(u.name) ? 0 : 1);
        const shares = ride && groupNode.shared;
        if (shares) uniforms.forEach(rankOf);
        uniforms.sort((x, y) => last(x) - last(y) || (shares ? rankOf(x) - rankOf(y) : 0));
        uniforms.sort = asItIs;
      }
      this.getUniforms = (stage) => {
        if (stage !== 'fragment') return getUniforms.call(this, stage);
        const all = groups.map((g) => g.uniforms);
        for (const g of groups) g.uniforms = g.uniforms.filter((u) => asked.has(u.name));
        const text = getUniforms.call(this, stage);
        groups.forEach((g, i) => (g.uniforms = all[i]));
        return text;
      };
      buildCode.call(this);
      this.vertexShader &&= rounded(renumbered(multiplied(this.vertexShader)));
      this.fragmentShader &&= rounded(renumbered(multiplied(handedOver(this.fragmentShader))));
      this.computeShader &&= multiplied(this.computeShader);
    };
    return b;
  };
}
