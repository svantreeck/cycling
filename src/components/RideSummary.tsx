/** What a finished ride earned: time, work, zones, the route's laps, waystones and climbs, and the check-in. */
import { fmtDur } from '../game/challenges';
import { placeOf } from '../game/world/trip';
import { KIND_ORDER, SEGMENT_KINDS } from '../game/segments';
import { statGains, SYSTEM_INFO, SYSTEMS } from '../game/stats';
import { ZONES } from '../game/zones';
import { frameLog } from '../ride3d/frameRate';
import { useGame } from '../store/gameStore';
import type { RideSummary } from '../store/persistence';
import { clock, convertDistance, distanceLabel } from '../units';
import { CoachNotesCard, RideCheckIn } from './CoachNotes';
import { segClock } from './ride/parts';
import { RideExport } from './RideExport';

export function RideSummaryCard() {
  const r = useGame((s) => s.lastRide)!;
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const showFps = useGame((s) => s.profile.settings.fps);
  const fps = showFps ? frameLog.rates(r.startedAt) : null;
  const { js, gpu } = frameLog.work(r.startedAt);
  return (
    <div className="card summary">
      <h3>Ride complete 🎉</h3>
      <div className="summary-grid">
        <div><span className="muted">Time</span> {clock(r.durationSec)}</div>
        {r.distanceM != null && (
          <div><span className="muted">Distance</span> {convertDistance(r.distanceM, unit).toFixed(1)} {distanceLabel(unit)}</div>
        )}
        <div><span className="muted">Work</span> {r.kj} kJ</div>
        <div><span className="muted">Avg</span> {r.avgPower} W</div>
        <div><span className="muted">Max</span> {r.maxPower} W</div>
        {r.avgHr != null && (
          <div><span className="muted">Heart rate</span> {r.avgHr} avg · {r.maxHr} max</div>
        )}
        {r.tss != null && <div><span className="muted">TSS</span> {r.tss}</div>}
        <div><span className="muted">XP</span> +{r.xpEarned}</div>
        <div><span className="muted">Workouts</span> {r.challenges.filter((c) => c.passed).length}/{r.challenges.length}</div>
        {fps?.average != null && fps.low != null && (
          <div><span className="muted">Frame rate</span> {Math.round(fps.average)} avg · {Math.round(fps.low)} 1% low</div>
        )}
        {fps && js && (
          <div><span className="muted">Per frame</span> app {js.average.toFixed(0)} ms, slowest 1% {js.slow.toFixed(0)}{gpu && ` · gpu ${gpu.average.toFixed(0)} ms`}{frameLog.mb && ` · ${frameLog.mb} MB`}</div>
        )}
      </div>
      {r.route && <RouteResults route={r.route} />}
      {/* near the top, so it's seen without scrolling past the check-in and coach notes */}
      <RideExport ride={r} />
      <ZoneDistribution zoneSec={r.zoneSec} />
      <StatGains zoneSec={r.zoneSec} />
      <RideCheckIn ride={r} />
      {r.durationSec >= 60 && <CoachNotesCard />}
    </div>
  );
}

/** The route part of a ride: where, how many laps, waystones lit, and climbs, sprints and laps timed. */
function RouteResults({ route: rr }: { route: NonNullable<RideSummary['route']> }) {
  const route = placeOf(rr.id);
  const name = (id: string) => route.segments.find((s) => s.id === id)?.name ?? id;
  const finished = KIND_ORDER.flatMap((kind) => rr.segments.filter((s) => s.kind === kind).map((s, i) => ({ ...s, name: kind === 'lap' ? `Lap ${i + 1}` : name(s.id) })));
  return (
    <div className="route-results">
      <div className="route-results-head">
        <span className="kicker">{route.region}</span>
        <strong>{route.name}</strong>
        <span className="muted">
          {[
            rr.laps > 0 && `${rr.laps} ${rr.laps === 1 ? 'lap' : 'laps'}`,
            `${rr.waystones} ${rr.waystones === 1 ? 'waystone' : 'waystones'} lit`,
            rr.questXp > 0 && `+${rr.questXp} quest XP`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {finished.map((s, i) => {
        const kind = SEGMENT_KINDS[s.kind];
        return (
          <div key={i} className="route-seg">
            {kind.icon} {s.name} <strong>{segClock(s.sec, s.kind)}</strong>
            {kind.allOut && !!s.peakW && <span className="muted small">peak {s.peakW} W</span>}
            {(s.kind === 'lap' || s.kind === 'climb') && !!s.avgW && <span className="muted small">{s.avgW} W average</span>}
            {s.best && <span className="pill gold-pill">New best</span>}
            {s.drafted && <span className="muted small">in the pacer's draft</span>}
          </div>
        );
      })}
    </div>
  );
}

function StatGains({ zoneSec }: { zoneSec: number[] }) {
  const g = statGains(zoneSec);
  const gained = SYSTEMS.filter((s) => g[s] >= 0.5);
  if (!gained.length) return null;
  return (
    <div className="stat-gains">
      {gained.map((s) => (
        <span key={s} className="pill" style={{ color: SYSTEM_INFO[s].color }}>
          {SYSTEM_INFO[s].icon} {SYSTEM_INFO[s].name} +{Math.round(g[s])}
        </span>
      ))}
    </div>
  );
}

export function ZoneDistribution({ zoneSec }: { zoneSec: number[] }) {
  const total = zoneSec.reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="zonedist">
      {zoneSec.map((s, i) =>
        s > 0 ? <div key={i} style={{ flex: s / total, background: ZONES[i].color }} title={`Z${i + 1}: ${fmtDur(s)}`} /> : null,
      )}
    </div>
  );
}
