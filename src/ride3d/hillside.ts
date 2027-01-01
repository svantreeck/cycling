/**
 * What gives a mountainside its shape from afar, without a triangle more: gullies that water has worn down it, and the
 * woods on its lower slopes. Both are worked out for each pixel from its place in the world. Close by there's neither, as
 * the ground is flatter there and has trees of its own.
 */
import { abs, cameraPosition, cos, dot, float, floor, Fn, fract, fwidth, If, int, length, Loop, max, min, mix, normalize, paint, sin, smoothstep, sqrt, vec2, vec3, vec4, type Val } from './tsl';

/** is it drawn? Not on low graphics */
export const hillsLive = { on: true };

/** two numbers for each square of a grid, 0…1 */
const scattered = (p: Val): Val => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
};
/** the nine squares round a place, one after another */
const around = (i: Val): Val => vec2(i.mod(int(3)), i.div(int(3))).sub(1);

/**
 * Ridges and gullies that run along `down`, one of each to a unit: how high a place is, -1…1, and how steeply that changes
 * along x and z. Each corner of a grid, a little off its place, has waves of its own across the slope, and they run into
 * those of the corners next to it.
 */
const furrowsAt = Fn(([p, down]: Val[]) => {
  const across = vec2(down.y.negate(), down.x);
  const square = floor(p).toVar();
  const sum = vec3(0).toVar();
  const all = float(1e-4).toVar();
  Loop({ start: int(0), end: int(4), type: 'int', condition: '<' }, ({ i }: Val) => {
    const at = square.add(vec2(i.mod(int(2)), i.div(int(2)))).toVar();
    const off = p.sub(at).sub(scattered(at).sub(0.5).mul(0.4)).toVar();
    // nothing is left of it by the time it's another four corners
    const much = max(dot(off, off).mul(-1.56).add(1), 0).toVar();
    If(much.greaterThan(0), () => {
      much.mulAssign(much);
      const turn = dot(off, across).mul(2 * Math.PI).toVar();
      sum.addAssign(vec3(cos(turn), across.mul(sin(turn).negate())).mul(much));
      all.addAssign(much);
    });
  });
  return sum.div(all);
});

/** gullies are this far apart, and the smaller ones that run into them (m) */
const APART_M = [150, 48];
/** they're there from so far off to so far (m), and on slopes from so steep to so steep (meters up per meter along) */
const FROM_M = [90, 380];
const STEEP = [0.03, 0.2];

/** At a place on a slope that faces `way`: how high it stands between gully (-1) and ridge (1), then how that leans, along x and z. */
export function gulliesAt(at: Val, way: Val, away: Val): Val {
  const steep = length(way.xz).div(max(way.y, 0.05)).toVar();
  const much = smoothstep(STEEP[0], STEEP[1], steep).mul(smoothstep(FROM_M[0], FROM_M[1], away)).toVar();
  const clear = smoothstep(0.15, 0.5, fwidth(at.x).add(fwidth(at.y)).div(APART_M[1])).oneMinus().mul(0.6).toVar();
  const all = vec3(0).toVar();
  // it's a good deal of work, and most of what's in sight is close by or level
  If(much.greaterThan(0.02), () => {
    // level ground has no way down, but any will do there
    const down = normalize(way.xz.add(vec2(1e-3, 0))).toVar();
    all.assign(furrowsAt(at.div(APART_M[0]), down));
    // the small ones turn toward the large
    If(clear.greaterThan(0.02), () => {
      all.addAssign(furrowsAt(at.div(APART_M[1]), normalize(down.sub(all.yz.mul(0.7)))).mul(clear));
    });
  });
  return all.mul(much);
}

/** a tree in those woods has this much room, is this tall, and this wide each way at its foot (m) */
const TREE = { room: 12.5, tall: 17, wide: 3.4 };
/** none reaches further out from its middle than so many times that */
const WIDEST = 1.38;
const SPRUCE = ['#1d4636', '#356b48'];
const AUTUMN = ['#c8702a', '#d99a35', '#a8412a'];
const FLOOR = '#2c3a2a';

/**
 * Woods seen from far off, standing up as the camera sees them: their color, and in `w` how much they hide of the ground at a
 * place that faces `way`, `pixelOn` being how far on along x and z the next pixel is. `thick` is how many of the trees there
 * are, `turning` how many of those are in their autumn colors, and `lean` is told how each of them catches the light.
 */
export function woodsAt(at: Val, way: Val, pixelOn: Val, thick: Val, turning: Val, lean: Val): Val {
  const to = cameraPosition.sub(at).toVar();
  const near = normalize(to.xz).toVar();
  const right = vec2(near.y.negate(), near.x);
  // for each meter nearer the camera than this spot, what's in sight of it is so much higher above the ground
  const rises = max(to.y.div(length(to.xz)).add(dot(way.xz, near).div(max(way.y, 0.05))), 0.02).toVar();
  // no more than three rows are looked at, so where you look along the ground they aren't as tall
  const tall = min(TREE.tall, rises.mul(TREE.room * 2.3)).toVar();
  const middle = floor(at.xz.add(near.mul(TREE.room * 1.2)).div(TREE.room)).toVar();
  const pixel = abs(dot(pixelOn, right)).add(0.02).toVar();
  const clear = smoothstep(1.2, 4, pixel).oneMinus().mul(smoothstep(3.5, 7, tall)).toVar();
  const color = paint(FLOOR).toVar();
  const hides = thick.mul(0.75).toVar();
  const way2 = vec2(near.x.greaterThan(0).select(1, -1), near.y.greaterThan(0).select(1, -1)).toVar();
  const soft = pixel.div(TREE.wide).toVar();
  const tree = ({ i }: Val) => {
    // from the back to the front
    const at2 = middle.add(around(i).mul(way2)).toVar();
    const luck = scattered(at2).toVar();
    const off = at2.add(luck.mul(0.8).add(0.1)).mul(TREE.room).sub(at.xz).toVar();
    const size = fract(luck.y.mul(31.3)).mul(0.45).add(0.75).toVar();
    const up = dot(off, near).mul(rises).div(tall.mul(size)).toVar();
    const side = dot(off, right).div(size.mul(TREE.wide)).toVar();
    // most of the nine don't reach this spot, and what's left to work out is most of the work
    If(abs(side).lessThan(soft.add(WIDEST)).and(up.greaterThanEqual(0)).and(up.lessThanEqual(1)).and(fract(luck.x.mul(3.1).add(luck.y.mul(5.7))).lessThanEqual(thick)), () => {
      const kind = fract(luck.x.add(luck.y).mul(13.7)).toVar();
      const leafy = smoothstep(-0.02, 0.02, turning.sub(fract(luck.x.mul(7.9))));
      // a spruce is ragged, as its branches hang in rows, and the others are round, lower and lumpy
      const round = up.mul(3.2).sub(1.1).toVar();
      const lumps = abs(sin(up.mul(17).add(kind.mul(9)).add(side.mul(2)))).mul(0.3).add(0.8);
      const width = mix(up.oneMinus().mul(fract(up.mul(-4.5)).mul(0.5).add(0.68)), sqrt(max(round.mul(round).oneMinus(), 0)).mul(1.25).mul(lumps), leafy);
      const there = smoothstep(soft.negate(), soft, width.sub(abs(side))).toVar();
      const spruce = mix(paint(SPRUCE[0]), paint(SPRUCE[1]), kind);
      const leaves = mix(mix(paint(AUTUMN[0]), paint(AUTUMN[1]), smoothstep(0.3, 0.6, kind)), paint(AUTUMN[2]), smoothstep(0.7, 0.9, kind));
      color.assign(mix(color, mix(spruce.mul(up.mul(0.5).add(0.65)), leaves.mul(up.mul(1.1).add(0.3)), leafy), there));
      lean.assign(mix(lean, near.mul(0.5).sub(right.mul(side.mul(0.8))), there));
      hides.assign(max(hides, there));
    });
  };
  // too far off to tell one from another, there's nothing to look for
  If(clear.greaterThan(0), () => Loop({ start: int(0), end: int(9), type: 'int', condition: '<' }, tree));
  // where a pixel has several trees in it, they run together
  const mean = mix(mix(paint(SPRUCE[0]), paint(SPRUCE[1]), 0.4), paint(AUTUMN[0]), turning).mul(0.8);
  lean.mulAssign(clear);
  return vec4(mix(mean, color, clear), mix(thick, hides, clear));
}
