/**
 * The gates over the road, the milestones beside it, and the signposts before the world's junctions.
 *
 * Each kind of gate has a color and a shape of its own, to be told apart from far off: ink and gold on stone pillars
 * for the start line, ember with a mountain on top for climbs and hills, green and striped for sprints. What they say
 * comes from the route (`gatesFor`).
 */
import * as THREE from 'three/webgpu';
import { climbStats, elevationAhead, linesOf, routeAt, type Route } from '../game/routes';
import { SEGMENT_KINDS, type Segment } from '../game/segments';
import { nearOnly } from './far';
import { BOARD, BOARD_Z, buildGate, covered, INK, MIDDLE, outline, slab, STONE_DARK, STYLE, TIMBER_DARK, WHITE, type GateKind } from './gates';
import { gradeColor } from './guide';
import { junctionSigns, type JunctionSign } from './junctions';
import { BLOB, CYL8, Kit, rng } from './kit';
import type { Steps } from './steps';
import type { Terrain } from './terrain';

export interface Gate {
  kind: GateKind;
  /** where it stands along the loop (m) */
  d: number;
  title: string;
  sub: string;
  /** the climb whose shape is drawn on it */
  profile?: Segment;
}

/** Every gate on a route: its start line, if it has one, and both ends of each climb and sprint. */
export function gatesFor(r: Route): Gate[] {
  return [
    ...linesOf(r).map((d): Gate => ({ kind: 'lap', d, title: r.name, sub: r.region })),
    ...r.segments.flatMap((s): Gate[] => {
      const lengthM = s.endM - s.startM;
      if (!SEGMENT_KINDS[s.kind].uphill)
        return [
          { kind: 'sprint', d: s.startM, title: 'Sprint', sub: `${s.name} · ${lengthM} m` },
          { kind: 'finish', d: s.endM, title: 'Finish', sub: s.name },
        ];
      const far = lengthM < 1000 ? `${lengthM} m` : `${(lengthM / 1000).toFixed(1)} km`;
      return [
        { kind: 'climb', d: s.startM, title: s.name, sub: `${far} at ${climbStats(r, s).avgGrade.toFixed(1)}%`, profile: s },
        { kind: 'summit', d: s.endM, title: s.kind === 'climb' ? 'Summit' : 'Top', sub: `${s.name} · ${Math.round(routeAt(r, s.endM).y)} m` },
      ];
    }),
  ];
}

/** Where a stone stands for each kilometer: a loop's are counted from its start line. */
export function stonesOn(r: Route): number[] {
  const from = r.open ? 0 : linesOf(r)[0];
  return r.link ? [] : Array.from({ length: Math.ceil(r.lengthM / 1000) - 1 }, (_, i) => from + (i + 1) * 1000);
}

/** a signpost's arms: how long, how tall, how far up each is, and how far each is turned from across the road toward the way it points (rad) */
const ARM = { long: 1.35, tall: 0.27, up: [2.3, 1.94], point: 0.13, turn: { on: 0.75, off: 0.3 } };
const POST_UP_M = 2.75;
const CREAM = '#f4efe0';

/** texture pixels to the meter */
const PX = 200;
const FONT = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** A flat face cut to a shape, with the picture laid over the rectangle it's drawn in. */
function face(s: THREE.Shape, x0: number, y0: number, w: number, h: number) {
  const g = new THREE.ShapeGeometry(s);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x0) / w, (p.getY(i) - y0) / h);
  return g;
}

/**
 * A picture painted once it's first drawn, and forgotten once the graphics card has it: a route's signs are about 2 MB each,
 * the world has 40, and a phone gives a page only so much.
 */
export function picture(wide: number, high: number, draw: (g: CanvasRenderingContext2D) => void) {
  const [width, height] = [Math.round(wide), Math.round(high)];
  const tex = new THREE.CanvasTexture(null as never);
  let painted: HTMLCanvasElement | undefined;
  let gone = false;
  Object.defineProperty(tex.source, 'data', {
    get() {
      if (gone) return { width, height };
      if (!painted) {
        painted = Object.assign(document.createElement('canvas'), { width, height });
        draw(painted.getContext('2d')!);
      }
      return painted;
    },
  });
  const forget = () => {
    // it would only be let go of some time later otherwise
    if (painted) painted.width = 0;
    painted = undefined;
  };
  tex.onUpdate = () => {
    gone = true;
    forget();
  };
  tex.colorSpace = THREE.SRGBColorSpace;
  // read at a slant, and from far off
  tex.anisotropy = 8;
  /** Have the graphics card forget it too, to be painted again when it's next drawn. */
  const release = () => {
    if (!gone) return;
    gone = false;
    tex.dispose();
    tex.needsUpdate = true;
  };
  return Object.assign(tex, { release });
}

/** Write a line as big as `px`, or smaller if it wouldn't fit in `w`. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, w: number, weight: number, color: string | CanvasGradient) {
  g.font = `${weight} ${px}px ${FONT}`;
  const wide = g.measureText(text).width;
  if (wide > w) g.font = `${weight} ${(px * w) / wide}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

/** Painted boards, one over another: each a shade of its own, with grain, nails and a gap below. Gives what to draw over the paint, to wear it. */
export function boards(g: CanvasRenderingContext2D, W: number, H: number, n: number, color: string, seed: number) {
  const rand = rng(seed);
  const h = H / n;
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  // it shows up more on a light board
  const c = new THREE.Color(color);
  const faint = 1 - 0.6 * Math.sqrt(Math.max(c.r, c.g, c.b) * 0.3 + c.g * 0.7);
  const grain: { x: number; y: number; long: number; dark: boolean; k: number; wave: number }[] = [];
  for (let i = 0; i < n; i++) {
    const tone = (rand() - 0.5) * 0.2;
    g.fillStyle = tone > 0 ? `rgba(255,255,255,${tone * 0.6})` : `rgba(0,0,0,${-tone * 1.4})`;
    g.fillRect(0, i * h, W, h);
    for (let j = 0; j < W / 70; j++) grain.push({ x: rand() * W, y: (i + 0.1 + rand() * 0.8) * h, long: 90 + rand() * 260, dark: rand() < 0.65, k: 0.04 + rand() * 0.09, wave: (rand() - 0.5) * h * 0.14 });
  }
  const wear = (much: number) => {
    for (const l of grain) {
      const k = l.k * much * faint;
      g.strokeStyle = l.dark ? `rgba(0,0,0,${k * 1.5})` : `rgba(255,255,255,${k})`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(l.x - l.long / 2, l.y);
      g.quadraticCurveTo(l.x, l.y + l.wave, l.x + l.long / 2, l.y);
      g.stroke();
    }
    for (let i = 1; i < n; i++) {
      g.fillStyle = `rgba(0,0,0,${0.55 * much * faint})`;
      g.fillRect(0, i * h - 3, W, 4);
      g.fillStyle = `rgba(255,255,255,${0.13 * much})`;
      g.fillRect(0, i * h + 1, W, 2);
    }
  };
  wear(1);
  return () => wear(0.4);
}

/** the shade a frame throws on the top and the left of what's inside it, and the light it lets in below */
function inset(g: CanvasRenderingContext2D, W: number, H: number, deep: number) {
  for (const [x, y, w, h, x1, y1, k] of [[0, 0, W, deep, 0, deep, 0.42], [0, 0, deep, H, deep, 0, 0.3]] as const) {
    const dark = g.createLinearGradient(0, 0, x1, y1);
    dark.addColorStop(0, `rgba(0,0,0,${k})`);
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.fillRect(x, y, w, h);
  }
}

/** Letters cut from board and nailed on: their shadow below them, and light along their top edges. */
export function raised(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, w: number, weight: number, color: string) {
  write(g, text, x + px * 0.03, y + px * 0.065, px, w, weight, 'rgba(0,0,0,0.5)');
  write(g, text, x, y - px * 0.02, px, w, weight, '#ffffff');
  const c = new THREE.Color(color);
  const fill = g.createLinearGradient(0, y - px * 0.4, 0, y + px * 0.4);
  fill.addColorStop(0, `#${c.getHexString()}`);
  fill.addColorStop(1, `#${c.clone().multiplyScalar(0.68).getHexString()}`);
  write(g, text, x, y, px, w, weight, fill);
}

/** Planks, the words, and what's drawn beside them, on a board `top` meters high. */
function paint(g: CanvasRenderingContext2D, gate: Gate, r: Route, top: number) {
  const st = STYLE[gate.kind];
  const [W, H] = [BOARD.half * 2 * PX, top * PX];
  // the part all boards have, below the bow or the point
  const h = (BOARD.ends - BOARD.y0) * PX;
  const y0 = H - h;
  const wear = boards(g, W, H, Math.round(top / 0.31), st.board, gate.title.length * 31 + gate.sub.length);
  if (gate.kind !== 'sprint' && gate.kind !== 'finish') {
    // a painted line round the edge, as the board goes
    const line = outline(gate.kind, -0.14).getPoints();
    g.strokeStyle = gate.kind === 'lap' ? '#c99a3a' : st.sub;
    g.lineWidth = 5;
    g.beginPath();
    for (const p of line) g.lineTo((p.x + BOARD.half) * PX, H - (p.y - BOARD.y0) * PX);
    g.closePath();
    g.stroke();
  }
  let [mid, room] = [W / 2, W * 0.86];
  const [y, step] = [y0 + h * 0.14, h * 0.72];
  if (gate.profile) {
    // the climb itself, on parchment, colored by how steep it is
    const [x, w] = [W * 0.66, W * 0.305];
    [mid, room] = [W * 0.34, W * 0.58];
    g.fillStyle = '#f3e6c4';
    g.fillRect(x, y, w, step);
    const { startM, endM } = gate.profile;
    const pts = elevationAhead(r, startM, endM - startM, 33);
    const lo = Math.min(...pts.map((p) => p.y));
    const hi = Math.max(...pts.map((p) => p.y));
    const at = (i: number) => [x + w * (0.06 + (0.88 * i) / 32), y + step * (0.86 - (0.7 * (pts[i].y - lo)) / (hi - lo))];
    for (let i = 0; i < 32; i++) {
      const [[a, b], [c, d]] = [at(i), at(i + 1)];
      g.fillStyle = gradeColor(((pts[i + 1].y - pts[i].y) / (pts[i + 1].d - pts[i].d)) * 100);
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c + 1, d);
      g.lineTo(c + 1, y + step * 0.92);
      g.lineTo(a, y + step * 0.92);
      g.fill();
    }
    g.strokeStyle = TIMBER_DARK;
    g.lineWidth = 9;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    pts.forEach((_, i) => g.lineTo(...(at(i) as [number, number])));
    g.stroke();
  } else if (gate.kind === 'sprint') {
    // chevrons pointing in from both ends, brighter toward the middle
    room = W * 0.46;
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = W / 2 + side * W * (0.44 - i * 0.062);
        const w = side * W * 0.036;
        g.fillStyle = ['#2f9c63', '#58cf88', '#ffe066'][i];
        g.beginPath();
        for (const [u, v] of [[1, 0], [0, 0], [-1, 0.5], [0, 1], [1, 1], [0, 0.5]]) g.lineTo(x + u * w, y + v * step);
        g.fill();
      }
  } else if (gate.kind === 'finish') {
    room = W * 0.5;
    const sq = h / 5;
    for (let i = 0; i * sq < W; i++)
      for (let j = 0; j < 5; j++) {
        const x = i * sq;
        if ((i + j) % 2 || (x + sq > W * 0.2 && x < W * 0.8)) continue;
        g.fillStyle = WHITE;
        g.fillRect(x, y0 + j * sq, sq, sq);
      }
  }
  // the words fill the bow of the start line's board too
  const lift = (y0 / 2) * (gate.kind === 'lap' ? 0.9 : 0.55);
  wear();
  raised(g, gate.title.toUpperCase(), mid, y0 + h * 0.4 - lift, h * 0.46, room, 900, st.title);
  write(g, gate.sub, mid, y0 + h * 0.77 - lift * 0.4, h * 0.235, room, 700, st.sub);
  inset(g, W, H, 34);
}

export interface SignsOpts {
  route: Route;
  terrain: Terrain;
  dusk: boolean;
  low: boolean;
  /** does snow lie at this height? */
  snowy: (y: number) => boolean;
}

/** What's painted on a gate shows from this near, and is blank boards from further off (m) */
const READ_M = 900;
/** it's painted a little before that, */
export const PAINT_AHEAD_M = 1000;
/** and the graphics card forgets it from this far off, once it's been out of the picture for so many frames */
const FORGET_M = 1200;
const FORGET_FRAMES = 90;

export class Signs {
  readonly group = new THREE.Group();
  private far: { map: ReturnType<typeof picture>; x: number; z: number; hidden: number }[] = [];
  private textures: THREE.Texture[] = [];
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  constructor(private o: SignsOpts) {}

  *build(): Steps {
    const { route } = this.o;
    for (const g of gatesFor(route)) {
      this.gate(g);
      yield;
    }
    for (const j of junctionSigns(route)) {
      this.signpost(j);
      yield;
    }
    this.milestones();
  }

  /** Have what's painted on it there only while you're near enough to read it. */
  private comesAndGoes(face: THREE.Object3D, map: ReturnType<typeof picture>, { x, z }: { x: number; z: number }) {
    map.userData.comesAndGoes = true;
    nearOnly(face, { x, z, within: READ_M });
    this.far.push({ map, x, z, hidden: 0 });
  }

  /** Painted, but never too dark to read: you mostly come to them from the side the sun isn't on. */
  private painted(map: THREE.Texture) {
    this.textures.push(map);
    return new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: this.o.dusk ? 0.4 : 0.45 });
  }

  private gate(gate: Gate) {
    const { route: r, low, snowy } = this.o;
    const p = routeAt(r, gate.d);
    const g = new THREE.Group();
    const k = new Kit();
    buildGate(k, gate.kind, snowy(p.y));
    const frame = k.build(this.solid)!;
    frame.castShadow = frame.receiveShadow = !low;
    const high = MIDDLE[gate.kind] - BOARD.y0;
    const map = picture(BOARD.half * 2 * PX, high * PX, (c) => paint(c, gate, r, high));
    const board = new THREE.Mesh(face(outline(gate.kind), -BOARD.half, BOARD.y0, BOARD.half * 2, high), this.painted(map));
    board.position.z = BOARD_Z + 0.004;
    this.comesAndGoes(board, map, p);
    g.add(frame, board);
    g.position.set(p.x, p.y, p.z);
    // it faces the riders coming up to it
    g.rotation.y = Math.atan2(p.dx, p.dz) + Math.PI;
    this.group.add(g);
  }

  /** A small wooden signpost: two arms, each pointing the way its road goes. */
  private signpost({ x, y, z, ry, arms }: JunctionSign) {
    const { low } = this.o;
    const g = new THREE.Group();
    const k = new Kit();
    k.add(CYL8, '#6d543f', { y: -1, sx: 0.13, sy: POST_UP_M + 1, sz: 0.13 });
    k.add(BLOB, '#6d543f', { y: POST_UP_M, sx: 0.17, sy: 0.14, sz: 0.17 });
    arms.forEach(({ name, side, on }, i) => {
      const { long, tall, point, turn } = ARM;
      const shape = new THREE.Shape([[-0.12, 0], [long - point, 0], [long, tall / 2], [long - point, tall], [-0.12, tall]].map(([u, v]) => new THREE.Vector2(u * side, v)));
      // both reach a little away from you, the one for straight on more so
      const away = side * turn[on ? 'on' : 'off'];
      k.push(0, ARM.up[i], 0, away);
      covered(k, 'planks', CREAM, slab(shape, 0.045), { z: 0.07 }, 1);
      k.pop();
      const [W, H] = [(long + 0.12) * PX * 1.5, tall * PX * 1.5];
      const map = picture(W, H, (c) => {
        boards(c, W, H, 1, CREAM, 41 + i)();
        write(c, name, W / 2 - side * 0.04 * PX, H * 0.53, H * 0.58, W * 0.8, 700, INK);
      });
      const front = new THREE.Mesh(face(shape, side > 0 ? -0.12 : -long, 0, long + 0.12, tall), this.painted(map));
      front.position.set(0, ARM.up[i], 0).add(new THREE.Vector3(0, 0, 0.119).applyAxisAngle(THREE.Object3D.DEFAULT_UP, away));
      front.rotation.y = away;
      this.comesAndGoes(front, map, { x, z });
      g.add(front);
    });
    const post = k.build(this.solid)!;
    post.castShadow = post.receiveShadow = !low;
    g.add(post);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    this.group.add(g);
  }

  /** A round-topped stone at every kilometer, all in one mesh, with their numbers side by side in one picture. */
  private milestones() {
    const { route: r, low } = this.o;
    const stones = stonesOn(r);
    const n = stones.length;
    if (!n) return;
    const [w, h] = [0.6, 1];
    const round = (grow: number, foot: number) => {
      const s = new THREE.Shape().moveTo(-w / 2 - grow, foot).lineTo(w / 2 + grow, foot);
      s.absarc(0, h - w / 2, w / 2 + grow, 0, Math.PI, false);
      return s.closePath();
    };
    const body = slab(round(0.05, -0.8), 0.24).translate(0, 0, -0.24);
    const k = new Kit();
    const faces = new Kit();
    const uvs: number[] = [];
    const flat = face(round(0, 0), -w / 2, 0, w, h).toNonIndexed();
    const uv = flat.getAttribute('uv');
    stones.forEach((d, i) => {
      const p = routeAt(r, d);
      const l = 4.6;
      const ry = Math.atan2(p.dx, p.dz) + Math.PI;
      for (const kit of [k, faces]) kit.push(p.x - p.dz * l, p.y, p.z + p.dx * l, ry);
      covered(k, 'plaster', STONE_DARK, body.clone(), {}, 2.5);
      faces.add(flat, '#ffffff', { z: 0.01 });
      for (const kit of [k, faces]) kit.pop();
      for (let j = 0; j < uv.count; j++) uvs.push((i + uv.getX(j)) / n, uv.getY(j));
    });
    const bodies = k.build(this.solid)!;
    bodies.castShadow = !low;
    const [cw, ch] = [120, 200];
    const map = picture(cw * n, ch, (g) => {
      g.fillStyle = '#e4dccb';
      g.fillRect(0, 0, cw * n, ch);
      const rand = rng(77);
      // pitted, and stained from the ground up
      for (let i = 0; i < 260 * n; i++) {
        g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(60,48,30,0.13)';
        g.fillRect(rand() * cw * n, rand() * ch, 1 + rand() * 2.5, 1 + rand() * 2);
      }
      const damp = g.createLinearGradient(0, ch * 0.72, 0, ch);
      damp.addColorStop(0, 'rgba(74,78,44,0)');
      damp.addColorStop(1, 'rgba(74,78,44,0.5)');
      g.fillStyle = damp;
      g.fillRect(0, 0, cw * n, ch);
      for (let i = 0; i < n; i++) {
        const x = cw * (i + 0.5);
        // a line cut round the edge, and the numbers cut into the stone: dark, with light on their lower edges
        for (const [off, color] of [[1.5, 'rgba(255,255,255,0.8)'], [0, 'rgba(70,58,40,0.55)']] as const) {
          g.strokeStyle = color;
          g.lineWidth = 2.5;
          g.beginPath();
          g.moveTo(x - cw * 0.41, ch + 9);
          g.arc(x, cw / 2 + off, cw * 0.41, Math.PI, 0);
          g.lineTo(x + cw * 0.41, ch + 9);
          g.stroke();
        }
        for (const [off, km, unit] of [[2.5, '#ffffff', '#ffffff'], [0, INK, '#b8452a']] as const) {
          write(g, `${i + 1}`, x, ch * 0.42 + off, 88, cw * 0.66, 900, km);
          write(g, 'km', x, ch * 0.76 + off * 0.7, 38, cw * 0.66, 700, unit);
        }
      }
    });
    const numbers = faces.build(this.painted(map), { inOrder: true })!;
    numbers.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.group.add(bodies, numbers);
  }

  /** Each frame, seen from (x, z): let go of what's painted on those far behind you. A gate's takes 2 MB, and the world has dozens. */
  see(x: number, z: number) {
    for (const s of this.far) {
      const away = Math.hypot(s.x - x, s.z - z);
      s.hidden = away < FORGET_M ? 0 : s.hidden + 1;
      if (s.hidden >= FORGET_FRAMES) s.map.release();
    }
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
  }
}
