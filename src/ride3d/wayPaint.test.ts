import * as THREE from 'three/webgpu';
import { REFERENCE_SETUP } from '../game/physics';
import { getRoute, ROUTE_IDS, routeAt } from '../game/routes';
import { listOf } from '../game/stepList';
import { switchTurn, tripRoute, type Trip } from '../game/world/trip';
import { pretend } from './pretend';
import { diffuseColor, pixel } from './sums';
import { FAR_M, NO_WAY, wayAhead, type Riding, type Way } from './way';
import { WayPaint } from './wayPaint';

vi.mock('./tsl', async (real) => ({ ...(await real<object>()), ...(await import('./sums')) }));

const steps = listOf([
  { label: 'Warm up', kind: 'warmup', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Interval', kind: 'work', durationSec: 60, mode: 'erg', targetPctFtp: 100 },
  { label: 'Cool down', kind: 'cooldown', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
]);
/** in one of its steps, for so long (s) */
const at = (stepIndex: number, stepElapsedSec: number, offsetW = 0) => ({
  workout: { steps, stepIndex, stepElapsedSec, ftp: 200, offsetW, holds: 110, rider: { heightCm: 178, weightKg: 82 }, bike: REFERENCE_SETUP },
});
/** what's inside: its strips, and the numbers their shaders go by */
interface Inside {
  mine: Strip;
  aside: Strip;
  letters: { says: string };
}
interface Strip {
  mesh: THREE.Mesh;
  from: number;
  lanes: THREE.Vector4[];
  colors: THREE.Vector4[];
  rider: { value: THREE.Vector4 };
  text: { value: THREE.Vector2 };
  put(...a: unknown[]): void;
  paint(letters: THREE.Texture): void;
}
/** Paint while someone rides from `from` on, for so many seconds at 60 frames each, with a reading four times a second. */
function painted(route: Riding['route'], ride: (way: (d: number, r: Partial<Riding>) => Way, paint: WayPaint, inside: Inside, frame: (d: number, way: Way, still?: boolean) => void) => void) {
  return pretend(async () => {
    const paint = new WayPaint(route);
    ride((d, r) => wayAhead({ route, d, v: 10, turn: null, attempt: null, workout: null, gap: null, ...r }), paint, paint as unknown as Inside, (d, way, still) => paint.update(1 / 60, { d, way, still }, false));
  });
}
const lake = getRoute('lake');

describe.each(ROUTE_IDS)('on %s', (id) => {
  const route = getRoute(id);
  it('lies on the road, just over it, as far as can be seen and a little behind the rider, start line and all', () =>
    painted(route, (way, _, { mine }, frame) => {
      for (const d of [0, 5, route.lengthM * 0.37, route.lengthM - 60, route.lengthM * 2 + 3]) {
        frame(d, way(d, at(0, 0)));
        const { geometry: g } = mine.mesh;
        const [pos, lay] = ['position', 'lay'].map((a) => g.getAttribute(a));
        const rows = g.drawRange.count / 12 + 1;
        expect(mine.from).toBeLessThan(d - 12);
        expect(mine.from + lay.getY(rows * 3 - 1)).toBeGreaterThan(d + FAR_M);
        for (let i = 0; i < rows * 3; i += 7) {
          const p = routeAt(route, mine.from + lay.getY(i));
          expect(Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z)).toBeCloseTo(Math.abs(lay.getX(i)), 2);
          expect(pos.getY(i) - p.y).toBeCloseTo(0.07, 2);
        }
        // it's only drawn from above
        const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, g.index!.getX(i)));
        expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
      }
    }));
});

it('is only laid again once you have ridden a good part of it, or the road changes', () =>
  painted(lake, (way, paint, { mine }, frame) => {
    const put = vi.spyOn(mine, 'put');
    const w = way(100, at(0, 0));
    for (let d = 100; d < 700; d += 0.16) frame(d, w);
    expect(put.mock.calls.length).toBeGreaterThan(3);
    expect(put.mock.calls.length).toBeLessThan(8);
    put.mockClear();
    paint.route = lake;
    frame(700, w);
    frame(700, w);
    expect(put).toHaveBeenCalledTimes(1);
  }));

it('is drawn once, fully clear, before there is anything to paint, and comes and goes gently', () =>
  painted(lake, (way, _, { mine, aside }, frame) => {
    frame(500, NO_WAY);
    expect([mine.mesh.visible, aside.mesh.visible]).toEqual([true, true]);
    expect(mine.rider.value.z).toBe(0);
    frame(500, NO_WAY);
    expect([mine.mesh.visible, aside.mesh.visible]).toEqual([false, false]);
    const w = way(500, { gap: 12 });
    let much = 0;
    for (let i = 0; i < 40; i++) {
      frame(500, w);
      expect(mine.rider.value.z - much).toBeLessThan(0.05);
      much = mine.rider.value.z;
    }
    expect(much).toBe(1);
    for (let i = 0; i < 40; i++) frame(500, NO_WAY);
    expect(mine.mesh.visible).toBe(false);
  }));

describe("a workout's steps", () => {
  /** where the step after the one you're on is painted (m along the road) */
  const next = ({ mine }: Inside) => mine.from + mine.lanes[1].x;

  it('glide to where they are worked out to be next, but follow a skip at once', () =>
    painted(lake, (way, _, inside, frame) => {
      const [now, sooner, skipped] = [way(1000, at(0, 100)), way(1000, { ...at(0, 100), v: 12 }), way(1000, at(1, 45))];
      const [end, moved, other] = [now, sooner, skipped].map((w) => w.lanes[0].toM);
      frame(1000, now);
      expect(next(inside)).toBeCloseTo(end, 1);
      // a quicker second moves the estimate by some meters: one frame later it has barely moved
      expect(moved - end).toBeGreaterThan(10);
      frame(1000, sooner);
      expect(next(inside)).toBeGreaterThan(end);
      expect(next(inside)).toBeLessThan(end + 1);
      frame(1000, skipped);
      expect(next(inside)).toBeCloseTo(other, 1);
    }));

  it('have a line across where the next begins, which stays there as you ride over it, and its watts before it', () =>
    painted(lake, (way, _, inside, frame) => {
      const { mine, letters } = inside;
      const soon = way(1000, at(0, 115));
      frame(1000, soon);
      const line = next(inside);
      expect(line).toBeCloseTo(soon.lanes[0].toM, 1);
      expect([mine.lanes[0].w, mine.lanes[1].w]).toEqual([0, 1]);
      expect(letters.says).toBe('200 W');
      expect(mine.from + mine.text.value.x).toBeCloseTo(line - 7.3, 1);
      // into the next step: the drawn rider is a little behind the reading that said so
      for (let d = line - 2; d < line + 10; d += 0.16) {
        frame(d, way(line + 2, at(1, 0.2)));
        expect(mine.from + mine.lanes[0].x).toBeCloseTo(line, 1);
        expect(mine.lanes[0].w).toBe(1);
        expect(letters.says).toBe('200 W');
      }
      // once that's behind you there's nothing written, until what comes after it is in sight
      frame(1070, way(1070, at(1, 2)));
      expect(mine.text.value.y).toBe(0);
      frame(1070, way(1070, at(1, 45)));
      expect([mine.text.value.y, letters.says]).toEqual([1, '100 W']);
    }));

  it('have nothing else written on the road, however far off it is', () =>
    painted(lake, (way, _, { mine, letters }, frame) => {
      const soon = way(1000, at(0, 114));
      const line = soon.lanes[0].toM;
      for (let i = 0; i < 60; i++) frame(1000, soon);
      /** how white the road is, so far to the side and along it, where a pixel takes in `long` meters of it */
      const white = (l: number, d: number, long: number) => {
        pixel.says.lay = { v: [l, d - mine.from], more: [0.05, long] };
        mine.paint(letters as never);
        return diffuseColor.v[0] * diffuseColor.v[3];
      };
      // far ahead the card reads a small size of the picture, in which the letters have run together with the black around them
      pixel.picture = [0.3, 0.3, 0.3, 1];
      // beside the steps themselves, which are painted down the middle
      for (const l of [-2.9, -2.4, 1.5, 2.9]) {
        for (let d = 1005; d < 1260; d++) {
          const long = (d - 1000) ** 2 / 2500;
          const off = Math.max(line - 7.3 - d, d - line - 0.35);
          if (off > long / 2) expect(white(l, d, long)).toBe(0);
        }
        expect(white(l, line, 0.1)).toBeGreaterThan(0.9);
      }
      expect(white(2, line - 4, 1)).toBeGreaterThan(0.5);
      expect(white(2.9, line - 4, 1)).toBe(0);
    }));

  it('show the watts you ride at, whatever you change them to', () =>
    painted(lake, (way, _, { letters }, frame) => {
      frame(1000, way(1000, at(0, 100, 5)));
      expect(letters.says).toBe('205 W');
    }));
});

describe('at a junction', () => {
  const trip: Trip = { start: 'town', switched: [] };
  const other = switchTurn(trip, 2);
  const turn = (t: Trip) => tripRoute(t).turns[2];
  const d = turn(trip).at - 80;
  const way = (t: Trip) => wayAhead({ route: tripRoute(t), d, v: 10, turn: turn(t), attempt: null, workout: null, gap: null });

  it('unrolls ahead of you, and again from the junction on when you choose the other way', () =>
    painted(tripRoute(trip), (_, paint, { mine, aside }, frame) => {
      const [stay, go] = [way(trip), way(other)];
      frame(d, stay);
      expect(mine.rider.value.y).toBeLessThan(10);
      for (let i = 0; i < 200; i++) frame(d, stay);
      expect(mine.rider.value.y).toBe(FAR_M);
      expect(aside.mesh.visible).toBe(true);
      const dashes = aside.from;
      paint.route = tripRoute(other);
      frame(d, go);
      // what lies before the junction is the same either way
      expect(mine.rider.value.y).toBeGreaterThanOrEqual(80);
      expect(mine.rider.value.y).toBeLessThan(90);
      expect(aside.from).not.toBe(dashes);
      // the rider is as far from the fork on either road
      expect(turn(other).at - d).toBeCloseTo(turn(trip).exit.d - (aside.from + aside.rider.value.x), 3);
    }));

  it('thins out to its end and to the front of what has unrolled, and the dashes too', () =>
    painted(tripRoute(trip), (_, paint, { mine, aside, letters }, frame) => {
      const go = way(trip);
      /** how much of a strip there is in its middle, so far along it (m) */
      const much = (strip: Strip, along: number) => {
        pixel.says.lay = { v: [0, along], more: [0.05, 0.1] };
        strip.paint(letters as never);
        return diffuseColor.v[3];
      };
      /** the biggest step in it from one meter to the next, from 15 m ahead of the rider on */
      const steepest = (strip: Strip) => {
        const all = Array.from({ length: FAR_M }, (_, i) => much(strip, strip.rider.value.x + 15 + i));
        return Math.max(...all.slice(1).map((m, i) => Math.abs(m - all[i])));
      };
      for (let i = 0; i < 200; i++) {
        frame(d, go);
        if (i > 30 && i % 20 === 0) expect(steepest(mine)).toBeLessThan(0.06);
      }
      // at the junction its end is near enough to be seen
      const near = turn(trip).parts - 20;
      frame(near, wayAhead({ route: tripRoute(trip), d: near, v: 10, turn: turn(trip), attempt: null, workout: null, gap: null }));
      const end = mine.lanes[0].y;
      expect(much(mine, end - 92)).toBeGreaterThan(0.9);
      expect(much(mine, end - 2)).toBeLessThan(0.06);
      const last = aside.lanes[0].y;
      expect(much(aside, last - 1)).toBeLessThan(0.06);
      // choosing the other way leaves the road up to the junction as it was
      for (let i = 0; i < 5; i++) frame(d, go);
      const before = much(mine, mine.rider.value.x + 60);
      paint.route = tripRoute(other);
      frame(d, way(other));
      expect(much(mine, mine.rider.value.x + 60)).toBeCloseTo(before, 2);
    }));

  it('is just there for someone who wants less motion', () =>
    painted(tripRoute(trip), (_, _paint, { mine }, frame) => {
      frame(d, way(trip), true);
      expect(mine.rider.value.y).toBe(FAR_M);
    }));
});
