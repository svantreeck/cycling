/** Where a ride can begin: on a map of the world, with the loop you'd go round lit, and by name. */
import { useMemo, type MouseEvent } from 'react';
import { routeAt } from '../../game/routes';
import { roundFacts, routeOf, START_IDS, STARTS, type StartId } from '../../game/world/trip';
import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import type { SpeedUnit } from '../../units';
import { landMap, whole } from '../ride/landMap';
import { roundWords } from './today';

/** the map is drawn in a square of so many points, of which this much is cut off at the top and the bottom, where there's nothing */
const SIZE = 256;
const CUT = 9;
const VIEW = `0 ${CUT} ${SIZE} ${SIZE - 2 * CUT}`;
/** the lines have a point this often along the road (m) */
const STEP_M = 40;

const share = (v: number, from = 0, of = SIZE) => `${(((v - from) / of) * 100).toFixed(2)}%`;

export function StartMap({ start, onPick }: { start: StartId; /** without it there's no choice */ onPick?(id: StartId): void }) {
  const map = useMemo(() => landMap(whole(SIZE), { stepM: STEP_M }), []);
  const rounds = useMemo(
    () =>
      START_IDS.map((id) => {
        const route = routeOf({ routeId: 'world', trip: { start: id, switched: [] } });
        const { lengthM } = roundFacts(STARTS[id].round);
        const at = Array.from({ length: Math.ceil(lengthM / STEP_M) + 1 }, (_, i) => routeAt(route, Math.min(lengthM, i * STEP_M))).map((p) => map.at(p.x, p.z));
        return { id, at, path: `M${at.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L')}` };
      }),
    [map],
  );
  /** A tap anywhere on the map picks the nearest loop: the dots alone are small for a finger. */
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    // from the keyboard it's the dot that has the focus
    if (!e.detail || !onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [((e.clientX - box.left) / box.width) * SIZE, CUT + ((e.clientY - box.top) / box.height) * (SIZE - 2 * CUT)];
    const near = (at: (typeof rounds)[number]['at']) => Math.min(...at.map(([a, b]) => Math.hypot(a - x, b - y)));
    onPick(rounds.reduce((a, b) => (near(b.at) < near(a.at) ? b : a)).id);
  };
  return (
    <div className="starts-map" onClick={pick}>
      <svg viewBox={VIEW} aria-hidden="true">
        <path d={map.lakes} fill="var(--water)" />
        <path d={map.rivers} fill="none" stroke="var(--water)" strokeWidth={1.7} />
        <path d={map.roads} fill="none" stroke="var(--road)" strokeWidth={3.8} strokeLinejoin="round" />
        <path d={rounds.find((r) => r.id === start)!.path} fill="none" stroke="var(--white)" strokeWidth={5.5} strokeLinejoin="round" />
      </svg>
      {rounds.map(({ id, at: [[x, y]] }) => (
        <button key={id} disabled={!onPick} aria-label={`Start from ${STARTS[id].name}`} aria-pressed={id === start} style={{ left: share(x), top: share(y, CUT, SIZE - 2 * CUT) }} onClick={(e) => !e.detail && onPick?.(id)}>
          <i />
        </button>
      ))}
    </div>
  );
}

/** The map, with the names and the arrows to go from one start to the next. */
export function StartPicker({ start, unit, onPick, by }: { start: StartId; unit: SpeedUnit; onPick(id: StartId): void; /** to the one so many before or after */ by(n: 1 | -1): void }) {
  const { name, about } = STARTS[start];
  const { long, up } = roundWords(start, unit);
  return (
    <section className="starts black" aria-label="Where to start">
      <StartMap start={start} onPick={onPick} />
      <div className="starts-keys">
        <button aria-label="The start before this one" onClick={() => by(-1)}>
          <Disc action="harder" mark="up" />
        </button>
        <button aria-label="The next start" onClick={() => by(1)}>
          <Disc action="easier" mark="down" />
        </button>
      </div>
      <div className="starts-name" aria-live="polite">
        <div>
          <h2>{name}</h2>
          <span>{about}</span>
        </div>
        <Fit as="p">{`${long} around, ${up}`}</Fit>
      </div>
    </section>
  );
}
