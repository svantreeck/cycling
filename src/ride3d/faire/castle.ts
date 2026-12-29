/**
 * The castle over the faire: a wall with a round tower at each corner, a gate between two more, which looks toward those who
 * come along the road, the great hall with its tall windows in the front, and the keep behind it. In its own frame x goes
 * along the road, +z toward it, and y 0 is the top of the crag it stands on (land.ts).
 */
import * as THREE from 'three/webgpu';
import type { Facing } from '../coverings';
import { BLOB, BOX, cyl, Kit, shade, SLAB, type Col } from '../kit';
import { FIRE } from '../lights';
import { gable, spire, type Roof } from '../roofs';
import { crown, turned, type Side } from '../rounded';
import { archPath, battlement, molding, pierced, RISE } from '../stonework';
import { block } from '../walls';
import type { Cloth } from './cloth';
import { showing } from './heraldry';

const STONE = '#d0c5ae';
const FOOT = '#a59a87';
const PALE = '#e6dcc8';
const SLATE: Roof = { of: 'slate', color: '#54709a' };
const CLAY: Roof = { of: 'clay', color: '#a8553a' };
const IRON = '#2b2e36';
const OAK = '#6a4a34';
const GOLD = '#d9ac3f';

/** the walls go this far into the ground, which falls away right beside them (m) */
const DEEP = 7;

export interface CastleKits {
  k: Kit;
  /** round walls, and round roofs: smooth */
  round: Kit;
  cones: Kit;
  /** what's lit after dark, or `k` by day */
  lit: Kit;
  /** coats of arms */
  signs: Kit;
  cloth: Cloth;
}

const POLE = cyl(6);
/** a pointed window 1 wide, as a flat piece and as its frame, from its sill up */
const TALL = 1.5;
const GLASS = new THREE.ShapeGeometry(new THREE.Shape(archPath(1, 0, TALL)));
const FRAME = new THREE.ExtrudeGeometry(new THREE.Shape(archPath(1, 0, TALL)), { depth: 1, bevelEnabled: false });
/** the corner towers: where, how thick and how high they are, and how high their roofs are, if they have one (m) */
const CORNERS = [
  { x: -22, z: 15, r: 4.6, h: 16.5, roof: 10.5 },
  { x: -22, z: -14, r: 4.2, h: 14, roof: 9 },
  { x: 22, z: -14, r: 4, h: 13.5, roof: 8.5 },
  { x: 22, z: 15, r: 4.4, h: 12.5, roof: 0 },
];
/** the walls between them: how high the walk along them is, and how thick they are */
const [WALL_H, WALL_T] = [7.6, 2.2];
const GATE = { x: -22, z: 2, out: 4.9, r: 3.2, h: 13 };
const KEEP = { x: 9.5, z: -5, w: 12.5, h: 21 };
const HALL = { x: 9.5, z: 10.8, w: 18, d: 11, h: 11.5, roof: 9 };
const STAIR = { x: 1.8, z: 1.6, r: 2.3, h: 27.5, roof: 8.5 };
/** what colors fly from it */
const ARMS = 'wheel';

export function castle(kits: CastleKits, dusk: boolean) {
  const { k, round, cones, lit, signs } = kits;
  const all = [...new Set([k, round, cones, lit, signs])];
  const glass: Col = dusk ? '#ffcf6b' : '#46566b';
  const at = (x: number, y: number, z: number, ry: number, draw: () => void) => {
    all.forEach((o) => o.push(x, y, z, ry));
    draw();
    all.forEach((o) => o.pop());
  };
  /** a pointed window in a pale frame, from its sill at the origin */
  const window = (w: number, h: number) => {
    const high = TALL + RISE;
    k.add(FRAME, PALE, { y: -0.16, z: -0.1, sx: w + 0.42, sy: (h + 0.4) / high, sz: 0.24 });
    lit.add(GLASS, glass, { z: 0.17, sx: w, sy: h / high });
    k.add(SLAB, PALE, { y: h * 0.4, z: 0.18, sx: 0.1, sy: h * 0.8, sz: 0.06 });
    if (h > 2) for (const y of [0.32, 0.6]) k.add(SLAB, PALE, { y: h * y, z: 0.18, sx: w, sy: 0.09, sz: 0.06 });
    k.add(SLAB, PALE, { y: -0.2, z: 0.12, sx: w + 0.6, sy: 0.2, sz: 0.42 });
  };
  /** a slit to shoot through */
  const loop = () => {
    k.add(SLAB, PALE, { sx: 0.8, sy: 2, sz: 0.12 });
    k.add(SLAB, '#2a2622', { z: 0.04, sx: 0.26, sy: 1.6, sz: 0.12 });
    k.add(SLAB, '#2a2622', { y: 0.2, z: 0.04, sx: 0.62, sy: 0.24, sz: 0.12 });
  };
  /** what's on a round wall `r` out, that way round it */
  const onRound = (r: number, a: number, y: number, draw: () => void) => at(Math.sin(a) * r, y, Math.cos(a) * r, a, draw);

  /** a pointed roof, `r` out at its eaves, that spreads a little at its foot, with a gold ball on top. Gives where a flag goes */
  const pointed = (r: number, y: number, h: number) => {
    const side: Side = [[r, y - 0.25], [r * 0.84, y + h * 0.1], [r * 0.64, y + h * 0.29], [r * 0.4, y + h * 0.56], [r * 0.17, y + h * 0.82], [0.02, y + h]];
    cones.add(turned(side, 28, true), SLATE.color);
    round.add(turned([[r * 0.7, y - 0.12], [r, y - 0.25]]), shade(FOOT, 0.7));
    k.add(BLOB, GOLD, { y: y + h, sx: 0.55, sy: 0.55, sz: 0.55 });
  };
  /** a staff with a flag at the top of it: `y` is its foot */
  const staff = (y: number, h: number, fly: (top: THREE.Vector3) => void) => {
    k.add(POLE, IRON, { y, sx: 0.16, sy: h, sz: 0.16 });
    k.add(BLOB, GOLD, { y: y + h, sx: 0.3, sy: 0.3, sz: 0.3 });
    fly(k.point(0, y + h - 0.1, 0));
  };

  /** a round tower, whose head is a little wider than the rest: with battlements, or a roof so high */
  const tower = (r: number, h: number, roof: number, n = 12) => {
    round.add(turned([[r * 1.3, -DEEP], [r * 1.2, 0.8], [r, 3.6], [r, h - 1.5]]), STONE);
    round.add(turned([[r, h * 0.56], [r + 0.14, h * 0.56 + 0.1], [r + 0.14, h * 0.56 + 0.34], [r, h * 0.56 + 0.44]]), PALE);
    const out = r + 0.6;
    round.add(turned([[r, h - 1.5], [out, h - 0.4]]), FOOT);
    round.add(turned([[out, h - 0.4], [out, h + 0.9], [out - 0.65, h + 0.9], [out - 0.65, h]]), STONE);
    const corbels = Math.round(r * 5);
    for (let i = 0; i < corbels; i++) {
      const a = ((i + 0.5) / corbels) * Math.PI * 2;
      k.add(SLAB, PALE, { x: Math.sin(a) * (r + 0.32), y: h - 0.8, z: Math.cos(a) * (r + 0.32), ry: a, sx: 0.36, sy: 0.85, sz: 0.62 });
    }
    round.add(turned([[out + 0.05, h - 0.42], [out + 0.12, h - 0.34], [out + 0.12, h - 0.16], [out, h - 0.08]]), PALE);
    if (roof) pointed(out + 0.65, h + 1.1, roof);
    else {
      round.add(crown(out, n, 1, 0.65).translate(0, h + 0.9, 0), STONE);
      round.add(turned([[out - 0.6, h + 0.02], [0, h + 0.05]]), FOOT);
    }
  };

  // ---- the corners
  CORNERS.forEach(({ x, z, r, h, roof }, i) =>
    at(x, 0, z, 0, () => {
      tower(r, h, roof);
      // what looks out: away from the middle
      const out = Math.atan2(x, z);
      for (const a of [-1.15, 0, 1.15]) onRound(r - 0.02, out + a, h * 0.36, loop);
      for (const a of [-0.75, 0.75]) onRound(r - 0.04, out + a, h * 0.66, () => window(0.95, 2.1));
      staff(roof ? h + 1.1 + roof : h, roof ? 3.2 : 7.2, (top) => (roof ? kits.cloth.pennant(top, 3.6, 1.25, [i ? 'red' : 'blue', 'gold']) : kits.cloth.flag(top, 4.2, 2.8, ARMS)));
      if (!i) onRound(r + 0.42, 0.3, h * 0.6, () => kits.cloth.banner(k, 1.9, 6.4, ARMS));
    }),
  );

  // ---- the walls between them
  const curtain = (x: number, z: number, long: number, ry: number) =>
    at(x, 0, z, ry, () => {
      block(k, STONE, long, WALL_H + DEEP, WALL_T, { y: -DEEP });
      block(k, FOOT, long, DEEP + 1.4, WALL_T + 0.8, { y: -DEEP });
      k.add(SLAB, PALE, { y: 1.5, z: WALL_T / 2 + 0.05, sx: long, sy: 0.22, sz: 0.7 });
      k.push(0, WALL_H, WALL_T / 2 - 0.05);
      battlement(k, STONE, long);
      k.pop();
    });
  curtain(-9, 15, 19, 0);
  curtain(18.5, 15, 3, 0);
  curtain(0, -14, 38, Math.PI);
  curtain(22, 0.5, 23, Math.PI / 2);
  for (const e of [-1, 1]) {
    const [from, to] = [GATE.z + e * (GATE.out + 2.4), e > 0 ? 12 : -11];
    curtain(-22, (from + to) / 2, Math.abs(to - from), -Math.PI / 2);
  }
  for (const x of [-14.5, -9, -3.5]) at(x, 4.2, 15 + WALL_T / 2 + 0.02, 0, loop);
  at(-9, WALL_H - 0.6, 15 + WALL_T / 2 + 0.3, 0, () => kits.cloth.banner(k, 1.7, 4.6, 'tower'));

  // ---- the gate: from here on +z is out of it, and x toward the road
  at(GATE.x, 0, GATE.z, -Math.PI / 2, () => {
    for (const e of [-1, 1])
      at(e * GATE.out, 0, 0.6, 0, () => {
        tower(GATE.r, GATE.h, 0, 10);
        for (const y of [4.6, 9]) onRound(GATE.r - 0.02, e * 0.5, y, loop);
        onRound(GATE.r + 0.4, 0, GATE.h * 0.8, () => kits.cloth.banner(k, 1.7, 6, e < 0 ? 'checks' : ARMS));
        staff(GATE.h, 5.6, (top) => kits.cloth.flag(top, 3.3, 2.2, e < 0 ? 'checks' : 'tower'));
      });
    const wide = 4;
    const spring = 3;
    const [w, h] = [GATE.out - 1.6, 10.4];
    pierced(k, STONE, [[-w, -DEEP], [w, -DEEP], [w, h], [-w, h]], [archPath(wide, 0, spring)], 3.6, { z: 0.4 });
    k.push(0, 0, 2.2);
    molding(k, PALE, wide, spring, 0.12, 0);
    k.pop();
    k.push(0, h, 1.9);
    battlement(k, STONE, w * 2);
    k.pop();
    // how dark it is under there, and the portcullis, half raised
    k.add(BOX, dusk ? '#4a2f1c' : '#1d1917', { y: 0, z: -1.5, sx: wide + 0.4, sy: 7, sz: 0.1 });
    k.add(BOX, FOOT, { y: -0.4, z: 0.4, sx: wide + 0.2, sy: 0.46, sz: 3.8 });
    for (let x = -1.8; x <= 1.85; x += 0.6) {
      k.add(BOX, IRON, { x, y: 3.1, z: 1.4, sx: 0.15, sy: 4, sz: 0.15 });
      k.add(BOX, IRON, { x, y: 2.85, z: 1.4, rz: Math.PI / 4, sx: 0.12, sy: 0.22, sz: 0.1 });
    }
    for (const y of [3.5, 4.3, 5.1, 5.9]) k.add(SLAB, IRON, { y, z: 1.4, sx: wide, sy: 0.14, sz: 0.11 });
    // whose castle it is
    k.add(SLAB, PALE, { y: 8.1, z: 2.24, sx: 2.9, sy: 2.9, sz: 0.16 });
    signs.add(showing(new THREE.PlaneGeometry(2.4, 2.4), ARMS), '#ffffff', { y: 8.1, z: 2.34 });
    // the bridge, let down on its chains
    k.push(0, 0.02, 2.1, 0, 0.035);
    for (let i = 0; i < 9; i++) k.add(SLAB, shade(OAK, 0.92 + (i % 3) * 0.12), { y: 0, z: 0.3 + i * 0.6, sx: wide + 0.3, sy: 0.24, sz: 0.56 });
    for (const e of [-1, 1]) k.add(SLAB, shade(OAK, 0.8), { x: e * (wide / 2 + 0.05), y: 0.16, z: 2.7, sx: 0.24, sy: 0.3, sz: 5.4 });
    k.pop();
    for (const e of [-1, 1]) {
      k.tube(POLE, IRON, new THREE.Vector3(e * 2.05, 6.6, 2.2), new THREE.Vector3(e * 2.05, 0.1, 7.1), 0.13);
      k.add(SLAB, IRON, { x: e * 2.75, y: 3.3, z: 2.4, rx: 0.35, sx: 0.14, sy: 1, sz: 0.14 });
      lit.add(BLOB, dusk ? '#ffb04a' : '#c98a4a', { x: e * 2.75, y: 4, z: 2.6, sx: 0.42, sy: 0.7, sz: 0.42 });
      if (dusk) lit.lamp(e * 2.75, 4, 2.8, FIRE);
    }
  });

  // ---- the keep
  at(KEEP.x, 0, KEEP.z, 0, () => {
    const { w, h } = KEEP;
    block(k, STONE, w, h + 1, w, { y: -1 });
    block(k, FOOT, w + 1, 3.4, w + 1, { y: -1 });
    for (const y of [2.5, 9.2, 15.4]) k.add(SLAB, PALE, { y, sx: w + (y < 3 ? 1.3 : 0.4), sy: 0.3, sz: w + (y < 3 ? 1.3 : 0.4) });
    for (let s = 0; s < 4; s++) {
      const ry = (s * Math.PI) / 2;
      const [x, z] = [Math.sin(ry), Math.cos(ry)];
      const on = (u: number, y: number, draw: () => void) => at(x * (w / 2) + z * u, y, z * (w / 2) - x * u, ry, draw);
      on(0, h, () => {
        k.push(0, 0, 0.25);
        battlement(k, STONE, w - 3);
        k.pop();
      });
      for (const [u, y] of [[-2.2, 11], [2.2, 11], [0, 16.8]]) on(u, y, () => window(y > 15 ? 1.7 : 1.2, y > 15 ? 3 : 2.7));
      // a small tower that hangs from each corner, with a roof of its own
      const [a, b] = [(x + z) * (w / 2 - 0.1), (z - x) * (w / 2 - 0.1)];
      at(a, 0, b, 0, () => {
        const r = 1.75;
        round.add(turned([[0.2, h - 7.6], [r * 0.7, h - 6.2], [r, h - 5]], 20), FOOT);
        round.add(turned([[r, h - 5], [r, h + 2.6]], 20), STONE);
        round.add(turned([[r + 0.12, h - 5.1], [r + 0.12, h - 4.8], [r, h - 4.7]], 20), PALE);
        for (const t of [-0.6, 0.6]) onRound(r - 0.03, Math.atan2(a, b) + t, h - 0.6, () => window(0.6, 1.5));
        pointed(r + 0.45, h + 2.7, 6);
      });
    }
    spire(k, SLATE, { wide: w - 3.4, h: 7.5, sides: 4, y: h + 0.1 });
    at(0, 0, 0, 0, () => staff(h + 7.4, 4.4, (top) => kits.cloth.flag(top, 3.8, 2.5, 'tower')));
  });

  // ---- the stair tower beside it, the highest of all, with a room at the top to look out of
  at(STAIR.x, 0, STAIR.z, 0, () => {
    const { r, h, roof } = STAIR;
    round.add(turned([[r * 1.2, -1], [r, 2], [r, h - 4.6]], 24), STONE);
    round.add(turned([[r, h - 4.6], [r + 0.75, h - 3.2]], 24), FOOT);
    round.add(turned([[r + 0.75, h - 3.2], [r + 0.75, h + 0.5]], 24), STONE);
    for (const y of [h - 3.3, h - 0.1]) round.add(turned([[r + 0.75, y], [r + 0.92, y + 0.08], [r + 0.92, y + 0.3], [r + 0.75, y + 0.38]], 24), PALE);
    for (let i = 0; i < 8; i++) onRound(r + 0.72, (i / 8) * Math.PI * 2, h - 2.6, () => window(0.95, 2));
    // it goes up and round
    for (let i = 0; i < 9; i++) onRound(r - 0.02, -2.3 + i * 0.62, 6.5 + i * 1.75, () => window(0.55, 1.2));
    pointed(r + 1.35, h + 0.6, roof);
    staff(h + 0.6 + roof, 4, (top) => kits.cloth.pennant(top, 5.2, 1.6, ['red', 'gold']));
  });

  // ---- the great hall
  at(HALL.x, 0, HALL.z, 0, () => {
    const { w, d, h, roof } = HALL;
    block(k, STONE, w, h + DEEP, d, { y: -DEEP });
    block(k, FOOT, w + 0.9, DEEP + 1.4, d + 0.9, { y: -DEEP });
    k.add(SLAB, PALE, { y: 1.5, sx: w + 1.1, sy: 0.22, sz: d + 1.1 });
    for (const y of [3.1, h - 0.1]) k.add(SLAB, PALE, { y, sx: w + 0.4, sy: 0.3, sz: d + 0.4 });
    const facing: Facing = { of: 'stone', color: STONE };
    gable(k, SLATE, { w: w - 1, d, h: roof, y: h, over: 0, eaves: 0.7, wall: facing });
    // its ends go up over the roof in steps
    const steps = 7;
    for (const e of [-1, 1])
      for (let i = 0; i < steps; i++) {
        const [z, up] = [d / 2 - ((i + 0.5) * d) / 2 / steps, ((i + 1) * roof) / steps + 0.55];
        for (const s of [-1, 1]) {
          block(k, STONE, 0.9, up, d / 2 / steps + 0.02, { x: e * (w / 2 - 0.45), y: h, z: s * z });
          k.add(SLAB, PALE, { x: e * (w / 2 - 0.45), y: h + up + 0.08, z: s * z, sx: 1.15, sy: 0.18, sz: d / 2 / steps + 0.16 });
        }
        if (i === steps - 1) block(k, STONE, 0.8, up + 0.9, 0.9, { x: e * (w / 2 - 0.45), y: h });
      }
    // tall windows, and buttresses between them
    const n = 5;
    const every = (w - 1) / n;
    for (let i = 0; i < n; i++) at((i - (n - 1) / 2) * every, 4, d / 2, 0, () => window(1.75, 6));
    for (let i = 0; i <= n; i++) {
      const x = (i - n / 2) * every;
      block(k, STONE, 0.85, 8.6 + DEEP, 1.7, { x, y: -DEEP, z: d / 2 + 0.6 });
      k.add(SLAB, PALE, { x, y: 9.2, z: d / 2 + 0.68, rx: 0.72, sx: 1, sy: 0.2, sz: 2.1 });
      block(k, STONE, 0.7, 2, 0.7, { x, y: 8.6, z: d / 2 + 0.3 });
      spire(k, { of: 'stone', color: PALE }, { wide: 0.95, h: 1.9, sides: 4, x, y: 10.6, z: d / 2 + 0.3 });
    }
    // dormers in the roof
    const slope = roof / (d / 2);
    for (const x of [-5.4, 0, 5.4]) {
      const z = d / 2 - 1.5;
      const y = h + 1.5 * slope;
      k.push(x, 0, 0);
      block(k, STONE, 1.9, 1.9, 2.6, { y: y - 0.6, z: z - 1.2 });
      k.pop();
      at(x, y - 0.1, z + 0.1, 0, () => window(0.9, 1.3));
      at(x, 0, z - 1.6, Math.PI / 2, () => gable(k, SLATE, { w: 3.4, d: 1.9, h: 1.7, y: y + 1.3, over: 0.1, eaves: 0.25, wall: facing }));
    }
    for (const e of [-1, 1]) at(e * (w / 2), 5, 1, (e * Math.PI) / 2, () => window(1.6, 4.4));
    // the chimneys of its two fireplaces
    for (const x of [-4, 4.6]) {
      block(k, STONE, 1.5, 6.4, 1.1, { x, y: h + 4.6, z: -2.4 });
      k.add(SLAB, PALE, { x, y: h + 11, z: -2.4, sx: 1.8, sy: 0.26, sz: 1.4 });
      for (const e of [-1, 1]) k.add(POLE, CLAY.color, { x: x + e * 0.38, y: h + 11.1, z: -2.4, sx: 0.5, sy: 0.9, sz: 0.5 });
    }
  });

  // ---- the kitchen, whose roof looks over the wall
  at(-8.5, 0, -9, 0, () => {
    block(k, '#d8cbb0', 13, 7.6, 6.6, { y: -0.5 }, 'plaster');
    gable(k, CLAY, { w: 13, d: 6.6, h: 5.4, y: 7.1, over: 0.4, eaves: 0.5, wall: { of: 'plaster', color: '#d8cbb0' } });
    block(k, STONE, 1.3, 8, 1.3, { x: 3.6, y: 6, z: -1.4 });
    k.add(SLAB, PALE, { x: 3.6, y: 14.1, z: -1.4, sx: 1.6, sy: 0.24, sz: 1.6 });
    for (const x of [-4, 0, 4]) at(x, 4, 3.3, 0, () => window(1, 1.8));
  });

  // ---- the yard, and the well in it
  block(k, '#b0a796', 42, 0.5, 27, { y: -0.42, z: 0.5 }, 'setts');
  at(-12, 0, 5, 0, () => {
    round.add(turned([[1.4, 0], [1.4, 1], [1, 1], [1, 0.1]], 20), STONE);
    for (const e of [-1, 1]) k.add(BOX, OAK, { x: e * 1.3, sx: 0.2, sy: 2.7, sz: 0.2 });
    gable(k, CLAY, { w: 2.8, d: 1.9, h: 0.9, y: 2.6, over: 0.2, eaves: 0.2 });
  });
}
