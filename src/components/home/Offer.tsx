/** The big block with what there is to ride, and the button beside it that starts it: the same on Home and in Train. */
import { useMemo, type ReactNode } from 'react';
import { roundFacts, routeOf, STARTS, type StartId } from '../../game/world/trip';
import { Bars } from '../../look/Bars';
import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import './offer.css';
import type { Go, Offer } from './offers';

/** `more`: what else there is to do about it, after the reason. */
export function OfferBlock({ offer: { title, facts, why, steps, round, news }, more }: { offer: Offer; more?: ReactNode }) {
  return (
    <section className={`offer ${news ? 'white' : 'black'}`}>
      <div className="offer-head">
        <Fit as="h1">{title}</Fit>
        {facts.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
      <p className="offer-why">
        {why} {more}
      </p>
      {steps ? <Bars steps={steps} /> : round && <Hills start={round} />}
    </section>
  );
}

/** `letter`: A on the Click presses it. `first`: Enter does too, to begin with. */
export function GoButton({ go: { big, small, quiet, busy }, letter, first, onPress }: { go: Go; letter: boolean; first?: boolean; onPress(): void }) {
  return (
    <button className={`go ${quiet ? 'black' : 'yellow'}`} data-long={big.length > 5 || undefined} disabled={busy} data-first={first} onClick={onPress}>
      <span className="go-big">
        {letter && <Disc action="select" />}
        <Fit as="b">{big}</Fit>
      </span>
      <small>{small}</small>
    </button>
  );
}

const [W, H] = [320, 40];
const POINTS = 120;
/** a flat road still looks flat: the drawing's height is at least so much (m) */
const RISES_M = 80;

/** The hills there are to the loop from a start, from its line round to it again. */
function Hills({ start }: { start: StartId }) {
  const shape = useMemo(() => {
    const route = routeOf({ routeId: 'world', trip: { start, switched: [] } });
    const n = Math.round(roundFacts(STARTS[start].round).lengthM / route.stepM);
    // there's some road behind the line too
    const line = route.leadM! / route.stepM;
    const ys = Array.from({ length: POINTS + 1 }, (_, i) => route.ys[line + Math.round((i / POINTS) * n)]);
    const low = Math.min(...ys);
    const rises = Math.max(RISES_M, Math.max(...ys) - low);
    return `M0 ${H}${ys.map((y, i) => `L${((i / POINTS) * W).toFixed(1)} ${(H - 4 - ((y - low) / rises) * (H - 6)).toFixed(1)}`).join('')}V${H}Z`;
  }, [start]);
  return (
    <svg className="hills" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={shape} fill="var(--climb)" />
    </svg>
  );
}
