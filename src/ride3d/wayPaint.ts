/**
 * The way ahead (way.ts), painted on the road.
 *
 * It's a strip along the road, a little longer than can be seen, which is only laid again once you've ridden some of it or
 * the road ahead changes. What's on it, where a step begins, how far it has unrolled, are numbers its shader goes by, so a
 * frame costs no more than setting those. There's a second strip for the dashes on the way that isn't taken at a junction.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { onTop, PAINT_M, ROAD_UP_M } from './roadSurface';
import { extend } from './shaders';
import { abs, attribute, clamp, diffuseColor, float, fract, fwidth, int, Loop, max, min, mix, paint, pow, shared, sharedList, texture, varying, vec2, vec3, vec4, type Val } from './tsl';
import { FAR_M, LANES, NO_WAY, slipColor, TURN_LANE, type Way } from './way';

/** the strip reaches this far to each side, just inside the road's edge lines, and lies this high over its route (m) */
const HALF_M = 3.05;
const LIFT_M = ROAD_UP_M + PAINT_M.ride;
/** it begins this far behind the rider, where a line they've just crossed can still be seen, and is laid again each time they've ridden so far (m) */
const BEHIND_M = 18;
const AGAIN_M = 120;
const LONGEST_M = BEHIND_M + AGAIN_M + FAR_M + 10;
/** the paint thins out over the last of what can be seen, and of what has unrolled (m) */
const THIN_M = 60;
/** and over the last of each way through a junction: that's far off, where less would be a few pixels (m) */
const TAIL_M = 90;
/** a line comes in from here to here in front of the rider, or between them and a pacer; the dashes too (m) */
const NEAR_M = [3, 12] as const;
const CLOSE_M = [0.9, 2.2] as const;
/** how much of the road it covers; its dark edges are this wide (m), so that it stands out from any road, and cover so much */
const COVERS = 0.96;
const EDGE_M = 0.12;
const EDGE_COVERS = 0.55;
/** the line across the road where a step begins (m) */
const ACROSS_M = 0.7;
/** what's written before it: how long the letters are and how much road they take across, and how far they keep off the line (m) */
const TEXT = { long: 6.4, wide: 5.2, off: 0.9 };
/** it stays until it's this far behind you, and then the next is written (m) */
const READ_M = 8;
/** the dashes on the other way: one every so far, so long, so wide, and how much they cover (m) */
const DASH = { every: 7, long: 4, wide: 0.64, covers: 0.85 };

/** a new way unrolls ahead of you in this long (s), and one chosen at a junction from there on in this long */
const UNROLL_SEC = 2.2;
const SWITCH_SEC = 0.6;
/** and it comes and goes this quickly (s) */
const FADE_SEC = 0.45;
/** how quickly a step's end settles on a new estimate (s); one this far off isn't an estimate any more (m) */
const EASE_SEC = 1.5;
const SNAP_M = 150;
/** the rider is drawn a little behind the trainer's last reading: a step that has just ended does so this near to them (m) */
const TRAIL_M = 25;
/** half-covered pixels come out this much lighter when they're mixed as light, in the effects' buffer: the power that makes up for it */
const AS_LIGHT = 1.55;

/** a strip's points: three across the road at each point of its route, as the road's surface has where it twists */
const ROWS = Math.ceil(LONGEST_M / 2.5) + 2;
const ACROSS = [-HALF_M, 0, HALF_M];

/** One strip of road that can be painted on. */
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private pos = new THREE.BufferAttribute(new Float32Array(ROWS * ACROSS.length * 3), 3);
  /** where each point is: to the right of the road's middle, and along it from the strip's beginning (m) */
  private lay = new THREE.BufferAttribute(new Float32Array(ROWS * ACROSS.length * 2), 2);
  /** the distance along its road that it begins at (m) */
  from = 0;
  /** each lane: from and to along the strip, half as wide as it is, and whether there's a line across where it starts */
  readonly lanes = Array.from({ length: LANES }, () => new THREE.Vector4());
  /** and its color, and how much of it there is */
  readonly colors = Array.from({ length: LANES }, () => new THREE.Vector4());
  /** the rider along the strip; how far ahead of them it has unrolled; how much there is of all of it; the power for mixing it as light */
  readonly rider = shared(new THREE.Vector4(0, FAR_M, 0, 1));
  /** where it comes in in front of them; how much its edges cover; 1 for dashes */
  readonly how = shared(new THREE.Vector4(...NEAR_M, EDGE_COVERS, 0));
  /** where the letters begin along the strip, and how much there is of them */
  readonly text = shared(new THREE.Vector2());
  /** over how much of what has unrolled it thins out (m); 1 if its first lane thins out to its end too, instead of stopping there */
  readonly thins = shared(new THREE.Vector2(THIN_M, 0));

  constructor(key: string, letters: THREE.Texture) {
    const g = new THREE.BufferGeometry();
    const index = new Uint16Array((ROWS - 1) * 12);
    for (let i = 0, n = 0; i < ROWS - 1; i++)
      for (const k of [0, 1]) {
        const [a, b] = [i * 3 + k, i * 3 + k + 3];
        for (const v of [a, a + 1, b, a + 1, b + 1, b]) index[n++] = v;
      }
    g.setAttribute('position', this.pos).setAttribute('lay', this.lay).setIndex(new THREE.BufferAttribute(index, 1));
    g.setDrawRange(0, 0);
    // drawn on top of the road's own lines; it's only ever seen from above
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, ...onTop(3) });
    this.mesh = new THREE.Mesh(g, extend(mat, `way ${key}`, { colored: () => this.paint(letters) }));
    this.mesh.frustumCulled = false;
    // under everything else you can see through
    this.mesh.renderOrder = -1;
  }

  /** Lay it along `route`, from `from` meters for `long`. */
  put(route: Route, from: number, long: number) {
    const { stepM } = route;
    const first = Math.floor(from / stepM);
    const rows = Math.min(ROWS, Math.ceil(long / stepM) + 1);
    this.from = first * stepM;
    for (let i = 0; i < rows; i++) {
      const p = routeAt(route, (first + i) * stepM);
      for (let k = 0; k < ACROSS.length; k++) {
        const l = ACROSS[k];
        this.pos.setXYZ(i * 3 + k, p.x - p.dz * l, p.y + LIFT_M, p.z + p.dx * l);
        this.lay.setXY(i * 3 + k, l, i * stepM);
      }
    }
    for (const a of [this.pos, this.lay]) a.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (rows - 1) * 12);
  }

  private paint(letters: THREE.Texture) {
    const at = varying(attribute('lay', 'vec2')).toVar();
    const across = abs(at.x).toVar();
    const along = at.y;
    // how much road a pixel covers, across and along: far ahead that's meters
    const wide = max(fwidth(at.x), 0.002).toVar();
    const long = max(fwidth(along), 0.002).toVar();
    /** the share of a pixel nearer to the road's middle than `half` */
    const within = (half: Val) => clamp(half.sub(across).div(wide).add(0.5), 0, 1);
    /** and of one between two places along it */
    const between = (from: Val, to: Val) => clamp(min(along.add(long.mul(0.5)), to).sub(max(along.sub(long.mul(0.5)), from)).div(long), 0, 1);
    const ahead = along.sub(this.rider.x).toVar();
    const { x: near, y: full, z: edges, w: dashed } = this.how;

    const color = vec3(0).toVar();
    const much = float(0).toVar();
    const lines = float(0).toVar();
    const [lanes, colors] = [this.lanes, this.colors].map((all) => sharedList(all, 'vec4'));
    Loop({ start: int(0), end: int(LANES), type: 'int', condition: '<' }, ({ i }: Val) => {
      const lane = lanes.element(i).toVar();
      const own = colors.element(i).toVar();
      const here = between(lane.x, lane.y).mul(own.w).toVar();
      const middle = within(lane.z).mul(COVERS).toVar();
      const rim = within(lane.z.add(EDGE_M)).mul(edges).mul(middle.oneMinus()).toVar();
      color.addAssign(own.rgb.mul(middle).add(paint('#14101c').mul(rim)).mul(here));
      much.addAssign(middle.add(rim).mul(here));
      lines.addAssign(between(lane.x.sub(ACROSS_M / 2), lane.x.add(ACROSS_M / 2)).mul(lane.w));
    });
    // dashes run together into a thinner line where a pixel covers more than one
    const dash = clamp(float(DASH.long / 2).sub(abs(fract(along.div(DASH.every)).mul(DASH.every).sub(DASH.long / 2))).div(long).add(0.5), 0, 1);
    const evenly = mix(dash, DASH.long / DASH.every, clamp(long.div(DASH.every), 0, 1));
    const far = min(clamp(float(FAR_M).sub(ahead).div(THIN_M), 0, 1), clamp(this.rider.y.sub(ahead).div(this.thins.x), 0, 1)).toVar();
    const tail = clamp(along.sub(lanes.element(int(0)).y).div(TAIL_M).add(1), 0, 1).mul(this.thins.y).oneMinus();
    const shown = pow(clamp(ahead.sub(near).div(full.sub(near)), 0, 1).mul(far).mul(tail), this.rider.w).mul(mix(1, evenly, dashed)).toVar();
    color.mulAssign(shown);
    much.mulAssign(shown);

    // the letters, white on black, and nothing beside them: in the small sizes of their picture, which are read far ahead, its edge is gray
    const { x: begins, y: there } = this.text;
    const spot = vec2(at.x.div(TEXT.wide).add(0.5), along.sub(begins).div(TEXT.long));
    const theirs = between(begins, begins.add(TEXT.long)).mul(within(float(TEXT.wide / 2)));
    const written = pow(texture(letters, spot).r, 0.45).mul(theirs).mul(there);
    const white = clamp(max(lines.mul(within(float(HALF_M))), written), 0, 1).mul(0.95).mul(far).toVar();
    color.assign(mix(color, vec3(1), white));
    much.assign(mix(much, 1, white));
    diffuseColor.assign(vec4(color.div(max(much, 0.0001)), much.mul(this.rider.z)));
  }
}

const LETTERS_PX = [512, 256] as const;

/** What's written on the road. */
class Letters {
  private canvas = Object.assign(document.createElement('canvas'), { width: LETTERS_PX[0], height: LETTERS_PX[1] });
  readonly texture = new THREE.CanvasTexture(this.canvas);
  private says = '';

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // it's read at a slant
    this.texture.anisotropy = 8;
    this.write('');
  }

  /** Is there something new on it? */
  write(text: string): boolean {
    if (text === this.says && text) return false;
    this.says = text;
    const g = this.canvas.getContext('2d')!;
    const [w, h] = LETTERS_PX;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `800 ${h}px Archivo, sans-serif`;
    // the letters fill the picture, however many there are, but for a little room all round
    const { width = w } = g.measureText(text) ?? {};
    g.save();
    g.translate(w / 2, h * 0.93);
    g.scale(Math.min(1.1, (w - 24) / (width || 1)), 1.2);
    g.fillText(text, 0, 0);
    g.restore();
    return (this.texture.needsUpdate = true);
  }
}

export interface PaintState {
  /** the rider's distance (m) */
  d: number;
  way: Way;
  /** the pacer's, if there is one */
  pacer?: { d: number } | null;
  /** nothing unrolls: it's just there */
  still?: boolean;
}

export class WayPaint {
  private letters = new Letters();
  private mine = new Strip('mine', this.letters.texture);
  private aside = new Strip('aside', this.letters.texture);
  readonly meshes = [this.mine.mesh, this.aside.mesh];
  /** the first frame draws them fully clear, so their shaders are ready before they're needed */
  private warm = false;
  private way = NO_WAY;
  /** where along the road each lane begins and ends as painted, and where it's worked out to end (m) */
  private starts = new Float64Array(LANES);
  private ends = new Float64Array(LANES);
  private goals = new Float64Array(LANES);
  /** where the first one began */
  private began = -Infinity;
  private much = 0;
  private reach = FAR_M;
  /** how far ahead it began to unroll (m): up to there it's all there */
  private unrolled = 0;
  private rolling = { speed: 0 };
  private laid = false;

  constructor(private on: Route) {
    for (const strip of [this.mine, this.aside]) strip.put(on, 0, 30);
    const white = new THREE.Color('#ffffff');
    this.aside.colors[0].set(white.r, white.g, white.b, DASH.covers);
    (this.aside.how.value as THREE.Vector4).set(3, 10, 0, 1);
    (this.aside.thins.value as THREE.Vector2).y = 1;
  }

  set route(route: Route) {
    this.on = route;
    this.laid = false;
  }

  /** `inLight`: is it mixed with the road as light (the effects' buffer), rather than as colors on the screen? */
  update(dt: number, s: PaintState, inLight: boolean) {
    const { d, way } = s;
    if (way !== this.way) this.take(way, d, !!s.still);
    const there = way.lanes.length || way.slip || way.other ? 1 : 0;
    this.much = Math.min(1, Math.max(0, this.much + (there ? dt : -dt) / FADE_SEC));
    this.reach = Math.min(FAR_M, this.reach + this.rolling.speed * dt);
    // once drawn, fully clear, it's ready for when it's needed
    this.mine.mesh.visible = this.much > 0 || !this.warm;
    this.aside.mesh.visible = (!!this.way.other && this.much > 0) || !this.warm;
    this.warm = true;
    const light = inLight ? AS_LIGHT : 1;
    // the front is never a hard edge: it thins out over all that has unrolled so far, until that's enough
    const front = Math.min(THIN_M, Math.max(1, this.reach - this.unrolled));
    (this.mine.thins.value as THREE.Vector2).x = front;
    (this.aside.thins.value as THREE.Vector2).x = front;
    if (this.mine.mesh.visible) this.drawMine(dt, s, light);
    const { other } = this.way;
    if (other) (this.aside.rider.value as THREE.Vector4).set(d - other.on + other.at - this.aside.from, this.reach, this.much, light);
  }

  /** Something about the way has changed. */
  private take(way: Way, d: number, still: boolean) {
    const was = this.way;
    // what fades out stays as it was
    if (way === NO_WAY) return;
    this.way = way;
    const { fork, other, lanes } = way;
    if (other && (other.route !== was.other?.route || other.at !== was.other.at || !this.much)) {
      this.aside.put(other.route, other.fromM, other.toM - other.fromM);
      this.aside.lanes[0].set(other.fromM - this.aside.from, other.toM - this.aside.from, DASH.wide / 2, 0);
    }
    const unrolls = (from: number, sec: number) => {
      this.reach = still ? FAR_M : from;
      this.unrolled = still ? 0 : from;
      this.rolling.speed = (FAR_M - from) / sec;
    };
    if (fork && !this.much) unrolls(0, UNROLL_SEC);
    else if (fork && was.fork?.nth === fork.nth && was.fork.takes !== fork.takes) unrolls(Math.max(0, fork.at - d), SWITCH_SEC);
    else if (fork && !was.fork && lanes[0]?.id === TURN_LANE) unrolls(0, UNROLL_SEC);

    const first = lanes[0];
    if (!first) return;
    // you've ridden into the next step: the line across stays where it was
    const next = was.lanes[0]?.id === first.id - 1 && this.ends[0] > d - TRAIL_M && this.ends[0] < d + TRAIL_M;
    const same = was.lanes[0]?.id === first.id;
    if (!same) this.began = next ? this.ends[0] : -Infinity;
    const ends = lanes.map(({ id, toM }) => {
      const k = was.lanes.findIndex((l) => l.id === id);
      return k >= 0 && this.much > 0 && Math.abs(this.ends[k] - toM) < SNAP_M ? this.ends[k] : toM;
    });
    lanes.forEach(({ toM }, i) => {
      this.ends[i] = ends[i];
      this.goals[i] = toM;
    });
    lanes.forEach(({ color, wide }, i) => {
      const { r, g, b } = colorOf(color);
      this.mine.colors[i].set(r, g, b, 1);
      this.mine.lanes[i].z = wide / 2;
    });
    for (let i = lanes.length; i < LANES; i++) this.mine.colors[i].w = this.mine.lanes[i].w = 0;
  }

  private drawMine(dt: number, { d, pacer }: PaintState, light: number) {
    const { mine } = this;
    const { lanes, slip } = this.way;
    const k = 1 - Math.exp(-Math.max(0, dt) / EASE_SEC);
    /** the lane whose beginning is written on the road */
    let says = -1;
    for (let i = 0; i < lanes.length; i++) {
      this.ends[i] += (this.goals[i] - this.ends[i]) * k;
      // the one you're on doesn't end behind you, and none ends before it begins
      if (i === 0 && lanes[0].fromM <= d) this.ends[0] = Math.max(this.ends[0], d + 0.5);
      if (i > 0) this.ends[i] = Math.max(this.ends[i], this.ends[i - 1]);
      this.starts[i] = lanes[i].id < 0 ? lanes[i].fromM : i ? this.ends[i - 1] : this.began;
      if (says < 0 && lanes[i].starts && this.starts[i] > d - READ_M && this.starts[i] < d + FAR_M) says = i;
    }
    // three.js only gives the graphics card another picture of them for a strip that has changed
    if (says >= 0 && this.letters.write(lanes[says].starts!)) this.laid = false;
    if (!this.laid || d - mine.from < BEHIND_M - 3 || d - mine.from > BEHIND_M + AGAIN_M) {
      mine.put(this.on, d - BEHIND_M, LONGEST_M);
      this.laid = true;
    }

    // a pacer who's getting away has the road up to them
    const from = slip && pacer ? pacer.d - 1.2 : -Infinity;
    for (let i = 0; i < lanes.length; i++) {
      const lane = mine.lanes[i];
      lane.x = Math.max(this.starts[i], from, d - 100) - mine.from;
      lane.y = Math.max(this.ends[i] - mine.from, lane.x);
      lane.w = lanes[i].starts && this.starts[i] > d - BEHIND_M ? 1 : 0;
    }
    (mine.thins.value as THREE.Vector2).y = lanes[0]?.id === TURN_LANE ? 1 : 0;
    (mine.text.value as THREE.Vector2).set(says < 0 ? 0 : this.starts[says] - TEXT.off - TEXT.long - mine.from, says < 0 ? 0 : 1);
    const how = mine.how.value as THREE.Vector4;
    if (slip && pacer && lanes.length < LANES) {
      const { r, g, b } = colorOf(slipColor);
      mine.lanes[lanes.length].set(d - 1 - mine.from, from - mine.from, 0.65, 0);
      mine.colors[lanes.length].set(r, g, b, slip);
      [how.x, how.y] = CLOSE_M;
    } else {
      if (lanes.length < LANES) mine.colors[lanes.length].w = 0;
      [how.x, how.y] = NEAR_M;
    }
    (mine.rider.value as THREE.Vector4).set(d - mine.from, this.reach, this.much, light);
  }
}

const colors = new Map<string, THREE.Color>();
function colorOf(hex: string): THREE.Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, (c = new THREE.Color(hex)));
  return c;
}
