/** What a finished ride earned: time, work, zones, the route's laps, waystones and climbs, and the check-in. */
import { fmtDur } from '../game/challenges';
import { getRoute } from '../game/routes';
import { statGains, SYSTEM_INFO, SYSTEMS } from '../game/stats';
import { ZONES } from '../game/zones';
import { useGame } from '../store/gameStore';
import type { RideSummary } from '../store/persistence';
import { convertDistance, distanceLabel } from '../units';
import { CoachNotesCard, RideCheckIn } from './CoachNotes';
import { segClock } from './ride/parts';
import { RideExport } from './RideExport';

export function RideSummaryCard() {
  const r = useGame((s) => s.lastRide)!;
  const unit = useGame((s) => s.profile.settings.speedUnit);
  return (
    <div className="card summary">
      <h3>Ride complete 🎉</h3>
      <div className="summary-grid">
        <div><span className="muted">Time</span> {fmtClock(r.durationSec)}</div>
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
        <div><span className="muted">Challenges</span> {r.challenges.filter((c) => c.passed).length}/{r.challenges.length}</div>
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

/** The route part of a ride: where, how many laps, waystones lit, and climbs and sprints timed. */
function RouteResults({ route: rr }: { route: NonNullable<RideSummary['route']> }) {
  const route = getRoute(rr.id);
  const name = (id: string) => [...route.climbs, ...route.sprints].find((c) => c.id === id)?.name ?? id;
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
      {rr.climbs.map((c, i) => (
        <div key={i} className="route-climb">
          ⛰ {name(c.id)} <strong>{fmtClock(c.sec)}</strong>
          {c.best && <span className="pill gold-pill">New best</span>}
        </div>
      ))}
      {rr.sprints?.map((c, i) => (
        <div key={`s${i}`} className="route-sprint">
          ⚡ {name(c.id)} <strong>{segClock(c.sec, 'sprint')}</strong>
          {c.peakW > 0 && <span className="muted small">peak {c.peakW} W</span>}
          {c.best && <span className="pill gold-pill">New best</span>}
        </div>
      ))}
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

export function fmtClock(sec: number) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`;
}
