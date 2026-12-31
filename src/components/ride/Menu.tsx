import { localDate } from '../../dates';
import { tierFor } from '../../game/avatarTiers';
import { isTest } from '../../game/challenges';
import { levelProgress } from '../../game/xp';
import { Icon } from '../../look/Icon';
import { useGame, type Screen } from '../../store/gameStore';
import { Speed } from './Numbers';
import { questList } from './questList';
import { useNow } from './useNow';

const PAGES: { id: Screen; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'challenges', label: 'Train' },
  { id: 'garage', label: 'Garage' },
  { id: 'settings', label: 'Settings' },
];

/** Upper right: a button that opens the menu, and closes whatever is open. */
export function Menu() {
  const menu = useGame((s) => s.menu);
  const setMenu = useGame((s) => s.setMenu);
  return (
    <>
      {menu === 'menu' && <Panel />}
      <button className="menu-disc black" aria-label={menu === 'map' ? 'Close the map' : menu ? 'Close the menu' : 'Menu'} aria-expanded={!!menu} onClick={() => setMenu(menu ? null : 'menu')}>
        <Icon name={menu ? 'close' : 'menu'} />
      </button>
    </>
  );
}

/** Your level, what there's to earn on this ride, the rest of the app, and the end of the ride. */
function Panel() {
  const levels = useGame((s) => s.profile.levels);
  const earned = useGame((s) => Math.floor(s.ride!.xp));
  const run = useGame((s) => !!s.run);
  const setMenu = useGame((s) => s.setMenu);
  const setScreen = useGame((s) => s.setScreen);
  const quests = useNow((s) => questList(s, localDate()));
  const { xp, need, stars, next } = levelProgress(levels);
  const go = (screen: Screen) => {
    setMenu(null);
    setScreen(screen);
  };
  return (
    <>
      {/* a tap beside it closes it too: the button does that for everyone else */}
      <div className="menu-off" onClick={() => setMenu(null)} />
      <div className="menu black" role="dialog" aria-label="Menu">
        <h2>
          Level {levels.level} <small>{stars ? `${stars} ${stars === 1 ? 'star' : 'stars'}` : tierFor(levels.level).title}</small>
        </h2>
        <span className="gauge">
          <i style={{ transform: `scaleX(${Math.min(1, xp / need)})` }} />
        </span>
        <p>
          {Math.max(1, Math.ceil(need - xp)).toLocaleString('en-US')} XP to {next}
          {earned > 0 && <span>+{earned.toLocaleString('en-US')} on this ride</span>}
        </p>
        {/* a workout's screen has no place for it */}
        {run && (
          <div className="numbers">
            <Speed />
          </div>
        )}
        <h3>Quests on this ride</h3>
        <ul className="quests">
          {quests.map((q) => (
            <li key={q.id} data-state={q.state}>
              <i className="quest-ring">{q.state === 'done' && <Icon name="check" />}</i>
              <span>
                <b>{q.name}</b>
                {q.say}
              </span>
              <b>{q.xp}</b>
            </li>
          ))}
        </ul>
        <nav aria-label="Pages">
          <button onClick={() => setMenu('map')}>World map</button>
          {PAGES.map((p) => (
            <button key={p.id} onClick={() => go(p.id)}>
              {p.label}
            </button>
          ))}
        </nav>
        <Ends />
      </div>
    </>
  );
}

/** Ends the workout or the test, if there's one, and the ride. */
function Ends() {
  const run = useGame((s) => s.run);
  // all that's asked for is done, and what's left is up to them
  const complete = useGame((s) => s.runSnap?.status === 'cooldown');
  const abortChallenge = useGame((s) => s.abortChallenge);
  const endRide = useGame((s) => s.endRide);
  const setMenu = useGame((s) => s.setMenu);
  const end = (what: () => void) => () => {
    setMenu(null);
    what();
  };
  return (
    <div className="menu-end">
      {run && (
        <button className="press white" onClick={end(abortChallenge)}>
          {isTest(run.challenge) ? (complete ? 'Finish the test' : "I'm done, end the test") : complete ? 'Finish the workout' : 'End workout'}
        </button>
      )}
      <button className={run ? 'press' : 'press white'} onClick={end(endRide)}>
        End ride
      </button>
      <p>Your ride keeps going while this is open</p>
    </div>
  );
}
