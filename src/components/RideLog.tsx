import { useState } from 'react';
import { ROUTE_IDS, type RouteId } from '../game/routes';
import { placeOf } from '../game/world/trip';
import { SEGMENT_KINDS, segmentTimes, type Segment } from '../game/segments';
import { useGame } from '../store/gameStore';
import { clock } from '../units';
import { dist, segClock } from './ride/parts';
import { RideExport } from './RideExport';
import { ZoneDistribution } from './RideSummary';

/** What you've ridden: best times and past rides. */
export function RideLog() {
  return (
    <>
      <BestTimes />
      <History />
    </>
  );
}

function History() {
  const profile = useGame((s) => s.profile);
  return (
    <div className="card">
      <h3>Ride history</h3>
      <p className="muted small">The last few rides keep a second-by-second file you can upload to Strava or other training sites.</p>
      {profile.rides.length === 0 ? (
        <p className="muted">No rides yet.</p>
      ) : (
        <table className="history">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Avg</th>
              <th>kJ</th>
              <th>XP</th>
              <th>Zones</th>
              <th>File</th>
            </tr>
          </thead>
          <tbody>
            {[...profile.rides].reverse().slice(0, 30).map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.startedAt).toLocaleDateString()}</td>
                <td>{clock(r.durationSec)}</td>
                <td>{r.avgPower} W</td>
                <td>{r.kj}</td>
                <td>+{r.xpEarned}</td>
                <td style={{ width: 160 }}>
                  <ZoneDistribution zoneSec={r.zoneSec} />
                </td>
                <td>
                  <RideExport ride={r} compact />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Your best time on every climb and sprint, and for a whole lap. */
function BestTimes() {
  const records = useGame((s) => s.profile.segments);
  const timed = (id: RouteId) => {
    const { segments, laps } = placeOf(id);
    return [...segments, ...laps].filter((x) => segmentTimes(records[x.id]).length);
  };
  // the routes ridden before there was a world have times of their own, for whoever has any: their roads weren't quite the same
  const before = ROUTE_IDS.filter((id) => timed(id).length);
  return (
    <div className="card best-times">
      <h3>Best times</h3>
      <p className="muted small">Climbs and hills count from the start arch to the top, sprints from the green banner to the line, and laps from the start line around to it again, stops included. Beat a best for bonus XP. Your three fastest times are kept.</p>
      {(['world', ...before] as const).map((id, i) => {
        const route = placeOf(id);
        return (
          <div key={id} className="best-route">
            {i === 1 && <p className="muted small">From before the Grand Tour, when each route was ridden by itself:</p>}
            <div className="best-route-name">
              <span className="kicker">{route.region}</span> <strong>{route.name}</strong>
            </div>
            <table className="history">
              <tbody>
                {(i ? timed(id) : [...route.segments, ...route.laps]).map((s) => (
                  <SegmentRows key={s.id} seg={s} />
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/** One climb, sprint or lap: its best time, opening to your fastest few, each of which can be deleted. */
function SegmentRows({ seg }: { seg: Segment }) {
  const profile = useGame((s) => s.profile);
  const deleteSegmentTime = useGame((s) => s.deleteSegmentTime);
  const [open, setOpen] = useState(false);
  const rec = profile.segments[seg.id];
  const times = segmentTimes(rec);
  const day = (at?: number) => (at ? new Date(at).toLocaleDateString() : '');
  return (
    <>
      <tr>
        <td>
          {SEGMENT_KINDS[seg.kind].icon} {seg.name}
        </td>
        <td className="muted best-extra">{dist(seg.endM - seg.startM, profile.settings.speedUnit)}</td>
        <td>
          <strong>{times.length ? segClock(times[0].sec, seg.kind) : '—'}</strong>
        </td>
        <td className="muted small">{times.length ? day(times[0].at) : rec?.count ? '' : 'not ridden yet'}</td>
        <td className="muted small best-extra">{rec?.count ? `${rec.count}×` : ''}</td>
        <td>
          {times.length > 0 && (
            <button className="btn small ghost" aria-expanded={open} aria-label={`${seg.name}: your fastest times`} onClick={() => setOpen(!open)}>
              {open ? '▴' : '▾'}
            </button>
          )}
        </td>
      </tr>
      {open &&
        times.map((t, i) => (
          <tr key={`${t.at}-${t.sec}`} className="best-time">
            <td className="muted">{['Best', '2nd', '3rd'][i]}</td>
            <td className="best-extra" />
            <td>{segClock(t.sec, seg.kind)}</td>
            <td className="muted small">{day(t.at)}</td>
            <td className="best-extra" />
            <td>
              <button
                className="btn small danger"
                aria-label={`Delete ${segClock(t.sec, seg.kind)} on ${seg.name}`}
                onClick={() => {
                  const after = i > 0 ? '' : times[1] ? ` ${segClock(times[1].sec, seg.kind)} becomes your best.` : ' You will have no time here.';
                  if (confirm(`Delete ${segClock(t.sec, seg.kind)} on ${seg.name}?${after} Your XP and ride history stay. This cannot be undone.`)) deleteSegmentTime(seg.id, i);
                }}
              >
                Delete
              </button>
            </td>
          </tr>
        ))}
    </>
  );
}
