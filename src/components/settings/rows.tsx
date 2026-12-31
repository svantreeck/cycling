/** The rows of Settings: what it is, then what there is to pick, and a few words about what's picked now. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Choices } from '../../look/Choices';
import { fits, type Measure } from './measures';
import './rows.css';

export function Row({ name, side, say, children }: { name: string; /** at the right of its name */ side?: string; say?: ReactNode; children?: ReactNode }) {
  return (
    <section className="set-row">
      <div className="set-head">
        <h2>{name}</h2>
        {side && <span>{side}</span>}
      </div>
      {children}
      {say && <p>{say}</p>}
    </section>
  );
}

const ON_OFF = [
  { value: true, label: 'On' },
  { value: false, label: 'Off' },
];
export const OnOff = ({ name, on, say, onPick }: { name: string; on: boolean; say?: ReactNode; onPick(on: boolean): void }) => (
  <Row name={name} say={say}>
    <Choices label={name} value={on} options={ON_OFF} onPick={onPick} />
  </Row>
);

/**
 * A number with a button for less and one for more, which can be held down. A tap on the number itself is for typing it.
 * It's saved once it has settled, or `atOnce` for what isn't saved yet anyway.
 */
export function Dial({ name, value, as, side, say, atOnce, onPick }: { name: string; value: number; as: Measure; side?: (v: number) => string; say?: string; atOnce?: boolean; onPick(v: number): void }) {
  const settling = useSettling(value, onPick);
  const [v, set] = atOnce ? [value, onPick] : settling;
  const [typed, setTyped] = useState<string | null>(null);
  const step = (dir: 1 | -1) => {
    const next = as.by(v, dir);
    if (fits(as, next)) set(next);
  };
  // it counts as it's typed: a tap on something else doesn't always leave the field first
  const type = (text: string) => {
    setTyped(text);
    const read = text === as.show(v) ? null : as.read(text);
    if (read !== null && fits(as, read)) set(read);
  };
  const text = typed ?? as.show(v);
  return (
    <Row name={name} side={side?.(v)} say={say}>
      <div className="set-dial" role="group" aria-label={name}>
        <Step label={`${name}: less`} mark="−" off={!fits(as, as.by(v, -1))} onStep={() => step(-1)} />
        <label>
          <input
            aria-label={`${name}, in ${as.spoken}`}
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            style={{ width: `${widthOf(text)}ch` }}
            value={text}
            onFocus={(e) => e.target.select()}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={() => setTyped(null)}
          />
          {as.unit}
        </label>
        <Step label={`${name}: more`} mark="+" off={!fits(as, as.by(v, 1))} onStep={() => step(1)} />
      </div>
    </Row>
  );
}

/** in digits, which are all as wide as each other. A space and the signs for feet and inches are half that */
const widthOf = (text: string) => Math.max(1, [...text].reduce((w, c) => w + (/\d/.test(c) ? 1 : 0.5), 0));

/** a button that's held down goes on after this long, and then as often as that (ms) */
const HELD_MS = 450;
const AGAIN_MS = 80;

function Step({ label, mark, off, onStep }: { label: string; mark: string; off: boolean; onStep(): void }) {
  const newest = useRef(onStep);
  useEffect(() => void (newest.current = onStep));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** it has gone on by itself, so letting go isn't a press */
  const went = useRef(false);
  const again = () => {
    went.current = true;
    newest.current();
    timer.current = setTimeout(again, AGAIN_MS);
  };
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      aria-label={label}
      disabled={off}
      onPointerDown={() => {
        went.current = false;
        stop();
        timer.current = setTimeout(again, HELD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!went.current) onStep();
        went.current = false;
      }}
    >
      {mark}
    </button>
  );
}

/** what's being set counts once it has stayed the same for so long (ms) */
const SETTLED_MS = 1200;

/** A value that shows at once as it's changed, and is saved when it has settled, or when they leave. */
function useSettling<T>(saved: T, save: (v: T) => void): [T, (v: T) => void] {
  const [draft, setDraft] = useState<{ v: T } | null>(null);
  const waiting = useRef<{ v: T } | null>(null);
  const newest = useRef(save);
  useEffect(() => void (newest.current = save));
  const settle = () => {
    const last = waiting.current;
    waiting.current = null;
    if (last) newest.current(last.v);
  };
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      settle();
      setDraft(null);
    }, SETTLED_MS);
    return () => clearTimeout(t);
  }, [draft]);
  useEffect(() => settle, []);
  const set = (v: T) => {
    waiting.current = { v };
    setDraft(waiting.current);
  };
  return [draft ? draft.v : saved, set];
}
