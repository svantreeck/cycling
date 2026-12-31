/**
 * The first visit, in four short steps: about you, your plan, your trainer and your first ride. They stand where the rows of
 * Settings do, with the start and you on it beside them. The plan and the trainer can wait, as Train and Home ask for them too.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { daysToEvent, GOALS } from '../../game/coach';
import { guessedFtp } from '../../game/zones';
import { Choices } from '../../look/Choices';
import { Tick } from '../../look/Icon';
import { usePresses } from '../../store/pagePresses';
import { useGame } from '../../store/gameStore';
import { DEFAULT_NAME } from '../../store/persistence';
import { useLook } from '../../store/useLook';
import { DeviceRows } from '../devices/DeviceRows';
import { GoButton, OfferBlock } from '../home/Offer';
import { StartPicture } from '../home/StartPicture';
import { EventDay, Goals } from '../plan/Goals';
import { Hours } from '../plan/Hours';
import { usePlan } from '../plan/usePlan';
import { BODY_UNITS, SPEED_UNITS, WeightAndHeight } from '../settings/groups';
import { FTP } from '../settings/measures';
import { Dial, Row } from '../settings/rows';
import './setup.css';
import { firstRide, goFrom, rideNow, STEPS } from './steps';

export function Setup() {
  const [step, setStep] = useState(0);
  /** as far as they've come */
  const [seen, setSeen] = useState(0);
  /** the FTP they say they have, once they do */
  const [ftp, setFtp] = useState<number | null>(null);
  const profile = useGame((s) => s.profile);
  const conn = useGame((s) => s.conn);
  const start = useGame((s) => s.tripStart);
  const look = useLook();
  const plan = usePlan();
  const { day, offer } = useMemo(() => firstRide(profile, ftp, start), [profile, ftp, start]);

  const finish = (ride: boolean) => {
    const { updateProfile, guessFtp, startChallenge, setScreen } = useGame.getState();
    // one they know goes into its history, so the coach takes it as tested and goes straight to training
    if (ftp === null) guessFtp();
    else updateProfile({ ftp });
    updateProfile({ settings: { ...useGame.getState().profile.settings, onboarded: true } });
    if (ride) startChallenge(day.workout.id);
    else setScreen('home');
  };
  const next = () => {
    if (step === STEPS.length - 1) return finish(rideNow(conn, day));
    setStep(step + 1);
    setSeen(Math.max(seen, step + 1));
  };
  const go = { ...goFrom(step, { planned: !!plan.plan, conn, day }), does: 'start' as const };
  usePresses({ select: () => !go.busy && next() });

  return (
    <main className="setup">
      <div className="setup-view">
        <StartPicture start={start} sky={profile.settings.sky} look={look} mood="neutral" phase={null} />
      </div>
      <nav className="setup-steps black" aria-label="Setting up">
        <p>Cadence Quest</p>
        <ol className="choices">
          {STEPS.map((name, i) => (
            <li key={name}>
              <button aria-current={i === step ? 'step' : undefined} disabled={i > seen} onClick={() => setStep(i)}>
                {i < seen && i !== step ? <Tick /> : <span className="disc">{i + 1}</span>}
                {name}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div key={step} className="setup-panel">
        {step === 0 && <AboutYou />}
        {step === 1 && <YourPlan {...plan} />}
        {step === 2 && (
          <Asks title="Connect your trainer" say="Switch it on and tap Connect. The other two are up to you.">
            <DeviceRows />
          </Asks>
        )}
        {step === 3 && (
          <Asks title="Your first ride" say={conn === 'connected' ? 'One question first, as every workout is built on the answer.' : "Your trainer isn't connected yet: there's a button for it at the start line. One question first."}>
            <KnowsFtp ftp={ftp} onPick={setFtp} />
            <OfferBlock
              offer={offer}
              more={
                rideNow(conn, day) && (
                  <button className="link" onClick={() => finish(false)}>
                    Look around first
                  </button>
                )
              }
            />
          </Asks>
        )}
      </div>
      <div className="setup-go">
        <GoButton go={go} letter onPress={next} />
      </div>
    </main>
  );
}

/** What a step asks for. The keyboard, or who hears the page, begins there. */
function Asks({ title, say, children }: { title: string; say: ReactNode; children: ReactNode }) {
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = top.current!.parentElement!;
    (panel.querySelector<HTMLElement>('[data-first]') ?? top.current!.querySelector('h1')!).focus({ preventScroll: true });
  }, []);
  return (
    <>
      <header ref={top}>
        <h1 tabIndex={-1}>{title}</h1>
        <p>{say}</p>
      </header>
      {children}
    </>
  );
}

function AboutYou() {
  const { settings } = useGame((s) => s.profile);
  const { updateProfile } = useGame.getState();
  const set = (patch: Partial<typeof settings>) => updateProfile({ settings: { ...settings, ...patch } });
  return (
    <Asks title="Welcome" say="Ride through a 3D world, level up, and let the coach plan your training. First, a few things about you.">
      <Name />
      <Row name="Measured in">
        <Choices label="Speed" value={settings.speedUnit} options={SPEED_UNITS} onPick={(speedUnit) => set({ speedUnit })} />
        <Choices label="Weight and height" value={settings.bodyUnit} options={BODY_UNITS} onPick={(bodyUnit) => set({ bodyUnit })} />
      </Row>
      <WeightAndHeight />
    </Asks>
  );
}

function Name() {
  const name = useGame((s) => s.profile.name);
  const [text, setText] = useState(name === DEFAULT_NAME ? '' : name);
  return (
    <Row name="Name">
      <input
        className="set-field"
        aria-label="Name"
        autoComplete="off"
        enterKeyHint="done"
        data-first
        placeholder={DEFAULT_NAME}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          useGame.getState().updateProfile({ name: e.target.value.trim() || DEFAULT_NAME });
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </Row>
  );
}

function YourPlan({ plan, undated, goal, pick, onDate, onHours }: ReturnType<typeof usePlan>) {
  const profile = useGame((s) => s.profile);
  return (
    <Asks title="What are you training for?" say={goal ? GOALS[goal].blurb : 'Pick one and say when you can ride. The coach plans your weeks around it, with a ride for each day.'}>
      <div className="setup-goal">
        <Goals goal={goal} onPick={pick} />
        {goal === 'event' && <EventDay date={undated ? undefined : plan?.eventDate} days={undated ? null : daysToEvent(plan, Date.now())} onPick={onDate} />}
      </div>
      <Hours profile={profile} byDay onPick={onHours} />
    </Asks>
  );
}

const KNOWS = [
  { value: false, label: 'Not yet' },
  { value: true, label: 'Yes' },
];
const WHAT = "It's the most watts you can hold for about an hour.";

function KnowsFtp({ ftp, onPick }: { ftp: number | null; onPick(ftp: number | null): void }) {
  const weightKg = useGame((s) => s.profile.weightKg);
  /** what they had set, should they change their mind twice */
  const last = useRef(ftp ?? guessedFtp(weightKg));
  const pick = (w: number) => onPick((last.current = w));
  return (
    <>
      <Row name="Do you know your FTP?" say={ftp === null ? `${WHAT} Your weight will do for a guess, and the Ramp Test finds it.` : WHAT}>
        <Choices label="Do you know your FTP?" value={ftp !== null} options={KNOWS} onPick={(knows) => onPick(knows ? last.current : null)} />
      </Row>
      {ftp !== null && <Dial name="FTP" value={ftp} as={FTP} side={(w) => `${(w / weightKg).toFixed(1)} W/kg`} atOnce onPick={pick} />}
    </>
  );
}
