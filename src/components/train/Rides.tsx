/** What you've ridden: your fastest times in each land, and the rides themselves. */
import { useMemo, useState } from 'react';
import { shortDate, shortDay } from '../../dates';
import { SEGMENT_KINDS, segmentTimes, type Segment, type SegmentKind } from '../../game/segments';
import { START_IDS } from '../../game/world/trip';
import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import { Sure } from '../../look/Sure';
import { ZoneBar } from '../../look/ZoneBar';
import { useGame } from '../../store/gameStore';
import { usePresses } from '../../store/pagePresses';
import type { RideSummary } from '../../store/persistence';
import { exportRide } from '../../strava/rideExport';
import { MAX_TRACKS, tracked } from '../../strava/track';
import { clock, convertDistance, distanceLabel } from '../../units';
import { loopAt, WorldLines } from '../home/StartMap';
import { height, segTime } from '../ride/words';
import { deletingWords, howTimed, rideName, timedFacts, timedPlaces } from './rideWords';

export function Rides() {
  return (
    <>
      <BestTimes />
      <Ridden />
    </>
  );
}

/** Your fastest times on the climbs and sprints of one land, and for a whole lap of it. */
function BestTimes() {
  const records = useGame((s) => s.profile.segments);
  const riding = useGame((s) => !!s.ride);
  const [at, setAt] = useState(() => START_IDS.indexOf(useGame.getState().tripStart));
  const [open, setOpen] = useState<string | null>(null);
  const places = useMemo(() => timedPlaces(records), [records]);
  const { name, start, timed } = places[Math.min(at, places.length - 1)];
  const to = (i: number) => {
    setAt((i + places.length) % places.length);
    setOpen(null);
  };
  usePresses(riding ? {} : { harder: () => to(at - 1), easier: () => to(at + 1) });
  return (
    <section className="best black" aria-label="Your best times">
      <div className="best-land">
        <div className="best-map" onClick={(e) => to(START_IDS.indexOf(loopAt(e)))}>
          <WorldLines lit={start} />
        </div>
        <div className="best-name" aria-live="polite">
          <Fit as="h2">{name}</Fit>
          <p>{start ? 'Your best times' : 'from before the Grand Tour'}</p>
        </div>
        <div className="best-keys">
          <button aria-label="The land before this one" onClick={() => to(at - 1)}>
            <Disc action="harder" mark="back" />
          </button>
          <button aria-label="The next land" onClick={() => to(at + 1)}>
            <Disc action="easier" mark="next" />
          </button>
        </div>
      </div>
      <ul>
        {timed.map((seg) => (
          <Timed key={seg.id} seg={seg} open={open === seg.id} onOpen={() => setOpen(open === seg.id ? null : seg.id)} />
        ))}
      </ul>
    </section>
  );
}

/** Its color on the road, and a lap's */
const EDGE = { climb: 'var(--climb)', hill: 'var(--climb)', sprint: 'var(--sprint)', lap: 'var(--white)' };

/** One climb, sprint or lap: your best, and opened the next two as well. */
function Timed({ seg, open, onOpen }: { seg: Segment; open: boolean; onOpen(): void }) {
  const rec = useGame((s) => s.profile.segments[seg.id]);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const deleteTime = useGame((s) => s.deleteSegmentTime);
  const [deleting, setDeleting] = useState<number | null>(null);
  const times = segmentTimes(rec);
  const [best] = times;
  const on = best?.at ? `, on ${shortDate(best.at)}` : best || rec?.count ? '' : ', not ridden yet';
  return (
    <li className="timed-row" data-open={open || undefined} style={{ '--edge': EDGE[seg.kind] }}>
      <button aria-expanded={open} onClick={onOpen}>
        <span>
          <Fit as="b">{seg.kind === 'lap' ? 'A whole lap' : seg.name}</Fit>
          <Fit>{`${timedFacts(seg, unit)}${on}`}</Fit>
        </span>
        <strong>{best ? <SegTime sec={best.sec} kind={seg.kind} /> : '–'}</strong>
      </button>
      {open && (
        <div className="timed-more">
          <p>
            {howTimed(seg.kind)} A new best is worth {SEGMENT_KINDS[seg.kind].bestXp} XP.{rec?.count ? ` Ridden ${rec.count === 1 ? 'once' : `${rec.count} times`}.` : ''}
          </p>
          {times.map((t, i) =>
            deleting === i ? (
              <Sure key={i} yes="Delete it" onYes={() => (deleteTime(seg.id, i), setDeleting(null))} onNo={() => setDeleting(null)}>
                {deletingWords(seg, times, i)}
              </Sure>
            ) : (
              <p key={i} className="timed-one">
                <span>{`${['Best', '2nd', '3rd'][i]}${t.at ? `, ${shortDate(t.at)}` : ''}`}</span>
                <b>{segTime(t.sec, seg.kind)}</b>
                <button aria-label={`Delete ${segTime(t.sec, seg.kind)} on ${seg.name}`} onClick={() => setDeleting(i)}>
                  <Icon name="close" />
                </button>
              </p>
            ),
          )}
        </div>
      )}
    </li>
  );
}

/** "4:12", or under a minute "20.9" with a small s to say what it is. */
function SegTime({ sec, kind }: { sec: number; kind: SegmentKind }) {
  const [time, s] = segTime(sec, kind).split(' ');
  return (
    <>
      {time}
      {s && <small> {s}</small>}
    </>
  );
}

/** the list shows so many, and so many more each time */
const SOME = 30;

function Ridden() {
  const { rides, totals, settings } = useGame((s) => s.profile);
  const [some, setSome] = useState(SOME);
  // the last few keep a file to export
  const files = useMemo(() => new Set(tracked()), [rides]);
  const { speedUnit: unit } = settings;
  if (!rides.length) {
    return (
      <section className="ridden" aria-label="Your rides">
        <header>
          <h2>No rides yet</h2>
        </header>
        <p>They're listed here once you've ridden, and the last {MAX_TRACKS} can be exported, for Strava or anywhere else.</p>
      </section>
    );
  }
  return (
    <section className="ridden" aria-label="Your rides">
      <header>
        <h2>{rides.length === 1 ? 'One ride' : `${rides.length} rides`}</h2>
        <p>{`${Math.round(convertDistance(totals.distanceM, unit)).toLocaleString('en-US')} ${distanceLabel(unit)}, ${height(totals.climbM, unit)} up`}</p>
      </header>
      <ol>
        {rides.slice(-some).reverse().map((r) => (
          <Ride key={r.id} ride={r} file={files.has(r.id)} />
        ))}
      </ol>
      {rides.length > some && (
        <button className="press" onClick={() => setSome(some + SOME)}>
          Show {Math.min(SOME, rides.length - some)} more
        </button>
      )}
      <p className="ridden-files">The last {MAX_TRACKS} rides can be exported, to upload them to Strava or anywhere else.</p>
    </section>
  );
}

function Ride({ ride: r, file }: { ride: RideSummary; file: boolean }) {
  const save = async () => {
    const saved = await exportRide(r).catch((e: unknown) => console.warn("The ride couldn't be exported", e));
    if (!saved) useGame.setState({ error: "This ride couldn't be exported" });
  };
  return (
    <li>
      <span className="ridden-day">
        <b>{shortDay(new Date(r.startedAt).getDay())}</b>
        {shortDate(r.startedAt)}
      </span>
      <span className="ridden-what">
        <Fit as="b">{rideName(r)}</Fit>
        <ZoneBar zoneSec={r.zoneSec} />
      </span>
      <span className="ridden-long">
        <b>{clock(r.durationSec)}</b>
        {`${r.avgPower} W`}
      </span>
      {file ? (
        <button className="press" aria-label={`Export ${rideName(r)}, ${shortDate(r.startedAt)}`} onClick={() => void save()}>
          Export
        </button>
      ) : (
        <i />
      )}
    </li>
  );
}
