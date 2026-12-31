/** The parts of a ride that's over: on the page right after it, and in Train where you open one in the list. */
import { useMemo, type ReactNode } from 'react';
import type { Stats } from '../../game/stats';
import { useGame } from '../../store/gameStore';
import type { RideSummary } from '../../store/persistence';
import { exportRide, STRAVA_UPLOAD_URL } from '../../strava/rideExport';
import { clock } from '../../units';
import { ZoneBar } from '../../look/ZoneBar';
import { Fit } from '../../look/Fit';
import './parts.css';
import { rideFacts, timesOf, zonesOf } from './summaryWords';

type Of = { ride: RideSummary };

/** `children`: what goes in the place that the numbers leave free. */
export function Facts({ ride, children }: Of & { children?: ReactNode }) {
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const facts = useMemo(() => rideFacts(ride, unit), [ride, unit]);
  return (
    <ul className="rode-facts">
      {facts.map(({ value, unit, label }) => (
        <li key={label}>
          <b>
            {value}
            {unit && <small> {unit}</small>}
          </b>
          <Fit>{label}</Fit>
        </li>
      ))}
      {children && <li className="rode-press">{children}</li>}
    </ul>
  );
}

/** The climbs, sprints and laps you were timed on. */
export function Times({ ride }: Of) {
  const times = useMemo(() => timesOf(ride), [ride]);
  if (!times.length) return null;
  return (
    <ul className="rode-times" aria-label="Your times">
      {times.map((t, i) => (
        <li key={i} data-kind={t.kind}>
          <span>
            <b>
              <Fit>{t.name}</Fit>
              {t.best && <em>Best</em>}
            </b>
            {t.say && <Fit>{t.say}</Fit>}
          </span>
          <strong>{t.time}</strong>
        </li>
      ))}
    </ul>
  );
}

/** How long it was in each kind of effort, and what that built. `after`: your fitness since, for the ride you've just finished. */
export function Zones({ ride, after }: Of & { after?: Stats }) {
  const zones = zonesOf(ride, after);
  if (!zones.length) return null;
  return (
    <div className="rode-zones">
      <ZoneBar zoneSec={ride.zoneSec} />
      <table>
        <caption className="sr-only">Time in each zone, and the fitness it built</caption>
        <tbody>
          {zones.map((z) => (
            <tr key={z.name}>
              <th scope="row">
                <i style={{ background: z.color }} />
                {z.name}
              </th>
              <td>{clock(z.sec)}</td>
              <td>{z.level ? <em>Level {z.level}</em> : z.gain > 0 && `+${z.gain}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Saves a ride as a file, or says that it couldn't be. */
export async function saveRide(ride: RideSummary) {
  const saved = await exportRide(ride).catch((e: unknown) => console.warn("The ride couldn't be exported", e));
  if (!saved) useGame.setState({ error: "This ride couldn't be exported" });
}

/** Where its file can go, after some words that lead there. */
export const FileHelp = ({ children }: { children: ReactNode }) => (
  <p className="rode-file">
    {children}{' '}
    <a href={STRAVA_UPLOAD_URL} target="_blank" rel="noreferrer">
      Strava's upload page
    </a>
    , or give it to intervals.icu, TrainingPeaks or Garmin Connect.
  </p>
);
