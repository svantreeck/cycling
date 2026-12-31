import type { ReactNode } from 'react';
import shop from '../../assets/workshop/workshop.webp?url&no-inline';
import type { Look } from '../../game/look';
import { WORKSHOP } from '../../ride3d/workshopView';
import { Rider } from './Rider';
import './stage.css';

const percent = (points: number) => `${(100 * points) / WORKSHOP.height}%`;
/** the rider's picture in the one of the workshop */
const PLACE = { height: percent(WORKSHOP.rider), bottom: percent(WORKSHOP.up - WORKSHOP.rider / 2) };

/** The rider in the workshop, who can be turned round. The workshop itself is a picture, so that it's there at once and only they have to be drawn. */
export function Stage({ look, children }: { look: Look; children?: ReactNode }) {
  return (
    <section className="stage" aria-label="Your rider">
      <div className="stage-room" style={{ '--wide': WORKSHOP.width, '--tall': WORKSHOP.height }}>
        <img src={shop} alt="" />
        <div className="stage-place" style={PLACE}>
          <Rider look={look} turned={0.3} turnable />
        </div>
      </div>
      {children}
    </section>
  );
}
