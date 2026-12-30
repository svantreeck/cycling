/**
 * How the graphics card draws what grows (leafage.ts): it puts every corner of a plant in its place, turns the tufts of leaves toward
 * you, bends it all in the wind, and lays its picture and its snow on it. Leaves, needles and bark share one material, so that a
 * tree is drawn in one go.
 */
import * as THREE from 'three/webgpu';
import { foliagePicture, LIFT } from './coverings';
import { MOST, SOFT } from './inShade';
import { Goes, Of, PICTURES, REACH, ROLLS, SINK, STIFF } from './leafage';
import { extend, type Change } from './shaders';
import { SNOW } from './snowCap';
import { abs, attribute, cameraPosition, cameraViewMatrix, clamp, cross, diffuseColor, distance, dot, float, floor, Fn, fract, frontFacing, length, max, mix, normalize, paint, positionGeometry, positionView, pow, select, shared, sign, sin, smoothstep, step, texture, varyingProperty, vec2, vec3, vec4, type Val } from './tsl';
import { breeze, type Wind } from './wind';

/** how far a treetop leans in a gust, for each meter of its height */
const LEAN = 0.05;
/** how light the leaves are that you see from below */
const UNDER = 0.5;
/** how round a tuft is */
const ROUND = 1.1;
/** how much of its picture is on each meter of a tuft, for a plant 1 m tall, whose leaves are smaller than a tree's: they grow with it by this power */
const LEAVES_A_M = 0.76;
const LEAVES_GROW = 0.4;
/** flowers have it on them too, so many times as small: petals */
const PETALS = 1.9;
/** Its leaves are always about as large on your screen (coverings.ts). They stand out more the further off a plant is, or it would look as if it were made of a few big lumps: from here to there (m), and by so much. */
const BOLDER_M = [30, 110] as const;
const BOLDER = 1.7;
/** And up to where you see them, and from where on you don't (m): there it's all haze. */
const SEEN_M = [140, 320] as const;
/** a plant turns into its next shape between these shares of the way to where that takes over */
export const TURNS = [0.6, 0.955] as const;

/** a few numbers for each plant, one after another: where its foot is and how tall it is; the way it's turned, by how stout it is, what lies on it (`lies`), and how far off its next shape takes over; its color; and that of its flowers or fruit, as one number */
export const EACH = 12;
/** how much snow lies on a plant, 0…1, and how far up it's in the shade (inShade.ts), as one number */
export const lies = (snow: number, shade: number) => Math.round(snow * 64) + (shade / MOST) * 0.999;
/** a color, from `asNumber` (trees.ts) */
const fromNumber = (n: Val): Val => {
  const of = (by: number) => floor(n.div(by)).mod(256).div(255);
  const c = vec3(of(65_536), of(256), of(1));
  return c.mul(c);
};

const way = varyingProperty('vec3', 'leafWay');
/** its color, and how easily snow lies there */
const own = varyingProperty('vec4', 'leafOwn');
/** where it is on its picture, and which that is */
const on = varyingProperty('vec3', 'leafOn');
/** whether a leaf is in the shade is looked up this far out from it, for each meter of the plant's height: its own bough's shade, which is far simpler than it is, would come out in spots */
const OUT = 0.09;
const lit = varyingProperty('vec3', 'leafLit');
/** from the first of these to the second (m) the sun's shadows make way for a soft one (inShade.ts): they'd lie across a few large tufts with a hard edge. The same for what's small, which has large tufts nearer by */
const TREE_SHADE_M = [28, 68] as const;
const SMALL_SHADE_M = [12, 30] as const;
/** how much of the sun that lets by, and how far it has taken over */
const soft = varyingProperty('vec2', 'leafSoft');

export class Greens {
  /** how sharp the picture is, 1 for an iPad's: on a smaller one plants turn into their simpler shapes nearer by */
  readonly sharp = shared(1);
  /** for those the sun's shadows fall on, tall and small, those near enough to see the pictures on them, and the rest */
  readonly near: THREE.MeshLambertMaterial;
  readonly low: THREE.MeshLambertMaterial;
  readonly mid: THREE.MeshLambertMaterial;
  readonly far: THREE.MeshLambertMaterial;

  /** `sun`: the way to it, 1 long */
  constructor(wind: Wind, sun: THREE.Vector3) {
    const placed = this.placed(wind, TREE_SHADE_M);
    const toSun = vec3(...sun.toArray());
    const make = (key: string, pictured: boolean, change: Change) =>
      extend(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), `greens ${key}`, { placed, colored: () => this.color(pictured), ...change });
    const seen = (v: Val) => cameraViewMatrix.mul(vec4(v, 0)).xyz;
    const shaded: Change = { shaded: lit, sunlit: (letBy) => mix(letBy, soft.x, soft.y), faces: () => seen(normalize(way)) };
    this.near = make('near', true, shaded);
    this.low = make('low', true, { ...shaded, placed: this.placed(wind, SMALL_SHADE_M) });
    // what faces the sun less gets less of it
    const faces = () => {
      const n = normalize(way).toVar();
      return seen(n.sub(toSun.mul(max(dot(n, toSun), 0).mul(soft.x.oneMinus()))));
    };
    [this.mid, this.far] = [make('mid', true, { faces }), make('far', false, { faces })];
  }

  private placed({ time, strength, from }: Wind, [shadedM, openM]: readonly [number, number]) {
    return Fn(() => {
      const [spot, turn, tint] = ['spot', 'turn', 'tint'].map((name) => attribute(name, 'vec4'));
      const [off, facing, axis, shade] = ['off', 'facing', 'axis', 'shade'].map((name) => attribute(name, 'vec4'));
      const all = floor(facing.w.mul(127).add(0.5)).toVar();
      const stiff = step(STIFF - 0.5, all).toVar();
      const code = all.sub(stiff.mul(STIFF)).toVar();
      const goes = floor(code.div(4)).toVar();
      const of = code.sub(goes.mul(4)).toVar();
      const [stays, tuft, sheet, wood] = [goes.lessThan(0.5), goes.mod(2).greaterThan(0.5), abs(goes.sub(Goes.Sheet)).lessThan(0.5), abs(of.sub(Of.Wood)).lessThan(0.5)];
      /** turned the way the plant is */
      const turned = (v: Val): Val => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));

      const end = turn.w.mul(this.sharp);
      const far = distance(spot.xz, from).toVar();
      const t = smoothstep(end.mul(TURNS[0]), end.mul(TURNS[1]), far).toVar();
      // for a tuft: which look it has, and how far it sinks
      const more = floor(axis.w.mul(127).add(127.5)).toVar();
      const roll = more.mod(ROLLS).div(ROLLS).toVar();
      const p0 = positionGeometry.mul(REACH).add(select(stays, axis.xyz.mul(off.z), select(tuft, facing.xyz.mul(floor(more.div(ROLLS)).mul(-SINK)), vec3(0))).mul(t)).toVar();
      const p = spot.xyz.add(turned(p0).mul(spot.w)).toVar();
      const gust = breeze(spot.xz, time).mul(strength).mul(stiff.oneMinus()).toVar();
      p.xz.addAssign(gust.mul(p0.y.mul(p0.y).mul(spot.w).mul(LEAN)));

      const to = normalize(cameraPosition.sub(p)).toVar();
      const grows = normalize(turned(axis.xyz)).toVar();
      const right = normalize(cross(grows, to).add(vec3(1e-5, 0, 0))).toVar();
      const up = select(tuft, cross(to, right), grows);
      // those that go do so late, while the others grow into their place
      const o = select(sheet, off.xy, mix(off.xy, off.zw, select(dot(off.zw, off.zw).lessThan(1e-7), t.mul(t), t))).toVar();
      const tremble = select(tuft, sin(time.mul(2.1).add(roll.mul(43)).add(p.x.mul(0.3))).mul(gust.x.mul(-0.16)), 0).toVar();
      const front = cross(right, grows).toVar();
      const level = right.mul(o.x).add(front.mul(off.z));
      const d = select(sheet, level.add(grows.mul(o.y)), right.mul(o.x.add(o.y.mul(tremble))).add(up.mul(o.y.sub(o.x.mul(tremble))))).toVar();
      const faces = normalize(turned(facing.xyz)).toVar();
      // each is round, a little, and so is a strip of wood
      const out = select(goes.greaterThan(2.5), right.mul(o.x), d).toVar();
      const bulges = faces.add(out.mul(float(ROUND).div(max(length(out), 0.02))));
      const round = level.div(max(length(level), 0.002)).add(front.mul(0.7)).add(grows.mul(select(wood, 0, 0.6)));
      way.assign(select(stays, faces, select(sheet, round, bulges)));
      p.addAssign(select(stays, vec3(0), d.mul(spot.w)));
      lit.assign(p.add(faces.mul(spot.w.mul(select(wood, 0, OUT)))));
      const shadeTo = fract(turn.z).mul(MOST / 0.999).toVar();
      soft.assign(vec2(smoothstep(shadeTo.sub(SOFT), shadeTo.max(1e-4), p0.y), smoothstep(this.sharp.mul(shadedM), this.sharp.mul(openM), far)));

      const kept = shade.rgb.mul(shade.rgb).div(shade.a.mul(shade.a));
      own.assign(vec4(kept.mul(select(wood, vec3(1), select(of.greaterThan(2.5), fromNumber(tint.w), tint.rgb))), floor(turn.z).div(64).mul(select(tuft, smoothstep(0.05, 0.75, faces.y), axis.w))));
      const flat = select(wood, vec2(sign(off.x).mul(0.25), p0.y.mul(2.4)), off.xy.mul(pow(spot.w, 1 - LEAVES_GROW).mul(LEAVES_A_M).mul(select(of.greaterThan(2.5), PETALS, 1))).add(fract(vec2(roll.mul(37.3), roll.mul(91.7)))));
      on.assign(vec3(select(stays, off.xy.mul(PICTURES), flat), select(tuft, of.mod(3), of)));
      return p;
    })();
  }

  private color(pictured: boolean) {
    const light: Val = float(1).toVar();
    if (pictured) {
      const all = texture(foliagePicture(), on.xy).toVar();
      const pic = select(on.z.lessThan(0.5), all.r.mul(LIFT.leaves), select(on.z.lessThan(1.5), all.g.mul(LIFT.needles), select(on.z.lessThan(2.5), all.b.mul(LIFT.bark), 1))).toVar();
      const far = length(positionView).div(this.sharp).toVar();
      const bold = mix(1, BOLDER, smoothstep(...BOLDER_M, far)).mul(smoothstep(...SEEN_M, far).oneMinus());
      light.assign(pic.sub(1).mul(bold).add(1));
    }
    const c = own.rgb.mul(light).mul(select(frontFacing, 1, UNDER));
    const lies = clamp(smoothstep(0.42, 0.56, own.w.add(light.sub(1).mul(0.175))), 0, 1).mul(step(0.01, own.w)).mul(select(frontFacing, 1, 0));
    diffuseColor.rgb.assign(mix(c, paint(SNOW), lies));
  }
}
