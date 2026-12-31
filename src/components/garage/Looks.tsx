/** How the rider and bike look: the rider in the workshop, and under them what there is to change. What isn't earned yet can be tried on, but not worn. */
import { useLayoutEffect, useRef } from 'react';
import { gearOf, lookOf, pick, type Cosmetics, type Look, type Self, type Slot } from '../../game/look';
import { Choices } from '../../look/Choices';
import { useGame } from '../../store/gameStore';
import { usePresses } from '../../store/pagePresses';
import { PARTS, tried, type Group, type Trying } from './lookParts';
import { Outfits } from './Outfits';
import { PartChoices } from './PartChoices';
import { Stage } from './Stage';
import { TryingOn } from './TryingOn';
import { YOU, YouChoices } from './YouChoices';

const GROUPS: { value: Group; label: string }[] = [
  { value: 'bike', label: 'Bike' },
  { value: 'kit', label: 'Kit' },
  { value: 'you', label: 'You' },
  { value: 'effects', label: 'Effects' },
  { value: 'outfits', label: 'Outfits' },
];

export interface Fitting {
  group: Group;
  /** the part last looked at in each group, by name */
  parts: Partial<Record<Group, string>>;
  trying: Trying;
  /** they've changed something for the first time: until now their gear followed their level */
  own?: boolean;
}
export const FITTING: Fitting = { group: 'bike', parts: {}, trying: {} };

export function Looks({ fitting, onFitting }: { fitting: Fitting; onFitting(change: Partial<Fitting>): void }) {
  const profile = useGame((s) => s.profile);
  const riding = useGame((s) => !!s.ride);
  const updateProfile = useGame((s) => s.updateProfile);
  const { cosmetics } = profile;
  const { level } = profile.levels;
  const { group, trying } = fitting;
  const on = tried(trying, { level, achievements: profile.achievements });
  const look = { ...lookOf(cosmetics, level), ...Object.fromEntries(on.map((t) => [t.slot, t.option.id])) } as Look;

  const wear = (next: Cosmetics, still: Trying = {}) => {
    onFitting({ trying: still, own: !!next.gear && (fitting.own || !cosmetics.gear) });
    if (next !== cosmetics) updateProfile({ cosmetics: next });
  };
  /** Put a choice on, or try it on if it's still to be earned. */
  const choose = (slot: Slot, id: string, locked: boolean) => {
    const { [slot]: was, ...rest } = trying;
    // tapping what's being tried on takes it off again
    if (locked) return onFitting({ trying: was === id ? rest : { ...rest, [slot]: id } });
    wear(gearOf(cosmetics, level)[slot] === id ? cosmetics : pick(cosmetics, level, slot, id), rest);
  };
  const takeOff = () => onFitting({ trying: {} });
  usePresses(on.length && !riding ? { easier: takeOff } : {});

  const parts = PARTS[group];
  const names = group === 'you' ? YOU : parts?.map((p) => p.name);
  const name = fitting.parts[group] ?? names?.[0];
  const row = useRef<HTMLDivElement>(null);
  // it opens at the one that's on
  useLayoutEffect(() => {
    const box = row.current!;
    const colors = box.querySelector<HTMLElement>('.colors');
    // solid colors stay in view beside the cards, or above them. On a phone they don't, and are what it opens at
    const stay = !!colors && getComputedStyle(colors).position === 'sticky';
    const it = colors && !stay ? null : box.querySelector<HTMLElement>('.picks [aria-pressed="true"]');
    const [left, top] = stay ? [colors.offsetWidth, colors.offsetHeight] : [0, 0];
    box.scrollLeft = it ? it.offsetLeft - left - (box.clientWidth - left - it.offsetWidth) / 2 : 0;
    box.scrollTop = it ? it.offsetTop - top - (box.clientHeight - top - it.offsetHeight) / 2 : 0;
  }, [group, name]);

  return (
    <>
      <Stage look={look}>
        {on.length > 0 ? <TryingOn tried={on} profile={profile} letter={!riding} onTakeOff={takeOff} /> : <Remark own={fitting.own} bike={group === 'bike'} />}
      </Stage>
      <section className="tray black" aria-label="What to change">
        <Choices label="What to change" className="tray-groups" value={group} options={GROUPS} onPick={(g) => onFitting({ group: g })} />
        <div className="tray-parts" role="radiogroup" aria-label="Which part">
          {names?.map((n) => (
            <button key={n} role="radio" aria-checked={n === name} onClick={() => onFitting({ parts: { ...fitting.parts, [group]: n } })}>
              {n}
            </button>
          ))}
        </div>
        <div ref={row} className="tray-row" data-of={group}>
          {parts && <PartChoices part={parts.find((p) => p.name === name)!} look={look} profile={profile} onPick={choose} onHide={(hideLocked) => (takeOff(), updateProfile({ settings: { ...profile.settings, hideLocked } }))} />}
          {group === 'you' && <YouChoices part={name!} look={look} onChange={(self: Partial<Self>) => wear({ ...cosmetics, self: { ...cosmetics.self, ...self } }, trying)} />}
          {group === 'outfits' && <Outfits cosmetics={cosmetics} level={level} onChange={wear} />}
        </div>
      </section>
    </>
  );
}

function Remark({ own, bike }: { own?: boolean; bike: boolean }) {
  if (own) return <p className="stage-remark black">This is your own look now. New gear waits here until you put it on.</p>;
  return bike ? <p className="stage-remark black">Looks never change your speed. Your level does.</p> : null;
}
