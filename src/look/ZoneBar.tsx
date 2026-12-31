import { ZONES } from '../game/zones';

/** How long a ride was in each power zone, as one bar in the zones' colors. */
export const ZoneBar = ({ zoneSec }: { zoneSec: number[] }) => (
  <span className="zones" aria-hidden="true">
    {zoneSec.map((sec, i) => sec > 0 && <i key={i} style={{ flexGrow: sec, background: ZONES[i].color }} />)}
  </span>
);
