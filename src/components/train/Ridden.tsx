/** The rides themselves, the last one first. One opens to all that's known of it. */
import { useMemo, useState } from 'react';
import { shortDate, shortDay } from '../../dates';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import { ZoneBar } from '../../look/ZoneBar';
import { useGame } from '../../store/gameStore';
import type { RideSummary } from '../../store/persistence';
import { MAX_TRACKS, tracked } from '../../strava/track';
import { clock, convertDistance, distanceLabel } from '../../units';
import { height } from '../ride/words';
import { Facts, FileHelp, saveRide, Times, Zones } from '../summary/parts';
import { earnedOn } from '../summary/summaryWords';
import { rideName } from './rideWords';

/** the list shows so many, and so many more each time */
const SOME = 30;

export function Ridden() {
  const { rides, totals, settings } = useGame((s) => s.profile);
  const [some, setSome] = useState(SOME);
  const [open, setOpen] = useState<string | null>(null);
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
          <Ride key={r.id} ride={r} file={files.has(r.id)} open={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)} />
        ))}
      </ol>
      {rides.length > some && (
        <button className="press" onClick={() => setSome(some + SOME)}>
          Show {Math.min(SOME, rides.length - some)} more
        </button>
      )}
      <FileHelp>The last {MAX_TRACKS} rides can be exported as files. Pick one on</FileHelp>
    </section>
  );
}

function Ride({ ride: r, file, open, onOpen }: { ride: RideSummary; file: boolean; open: boolean; onOpen(): void }) {
  return (
    <li data-open={open || undefined}>
      <button aria-expanded={open} onClick={onOpen}>
        <span className="ridden-day">
          <b>{shortDay(new Date(r.startedAt).getDay())}</b>
          {shortDate(r.startedAt)}
        </span>
        <span className="ridden-what">
          <b className="opens">
            <Fit>{rideName(r)}</Fit>
            <Icon name="next" />
          </b>
          <ZoneBar zoneSec={r.zoneSec} />
        </span>
        <span className="ridden-long">
          <b>{clock(r.durationSec)}</b>
          {`${r.avgPower} W`}
        </span>
      </button>
      {file && (
        <button className="press" aria-label={`Export ${rideName(r)}, ${shortDate(r.startedAt)}`} onClick={() => void saveRide(r)}>
          Export
        </button>
      )}
      {open && <Opened ride={r} />}
    </li>
  );
}

const Opened = ({ ride }: { ride: RideSummary }) => (
  <div className="ridden-more">
    <Facts ride={ride} />
    <div>
      <p className="ridden-xp">
        <b>+{ride.xpEarned.toLocaleString('en-US')}</b> XP
      </p>
      {earnedOn(ride).map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
    <Zones ride={ride} />
    <Times ride={ride} />
  </div>
);
