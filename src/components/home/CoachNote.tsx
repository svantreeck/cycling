import { useState } from 'react';
import type { Insight } from '../../game/insights';
import { Icon } from '../../look/Icon';
import { useGame } from '../../store/gameStore';

/**
 * What the coach has noticed. A few words, which open up to all of it; but an FTP that has gone up is news, with what to do
 * about it. It only ever changes on a tap: it may not have been you riding.
 */
export function CoachNote({ note }: { note: Insight }) {
  const { raiseFtp, dismissFtpNudge } = useGame.getState();
  const to = note.raiseFtpTo;
  if (to == null) return <Remark brief={`${note.brief[0].toUpperCase()}${note.brief.slice(1)}`} text={note.text} />;
  return (
    <section className="remark white" aria-label="From your coach">
      <p>{note.text}</p>
      <div className="remark-do">
        <button className="press yellow" onClick={() => raiseFtp(to)}>
          Raise it to {to} W
        </button>
        <button className="press" onClick={dismissFtpNudge}>
          Not now
        </button>
      </div>
    </section>
  );
}

/** Something in a few words, with the rest a tap away. */
function Remark({ brief, text }: { brief: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button className="remark brief" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{open ? text : brief}</span>
      <Icon name={open ? 'down' : 'up'} />
    </button>
  );
}

/** Why there's no rider at the start, and no world to ride in. */
export const No3D = () => (
  <Remark brief="No 3D in this browser" text="This browser can't draw the 3D world, as that takes WebGPU: iOS 26 or later on an iPhone or iPad, or an up-to-date Chrome or Edge. The rest works as usual." />
);
