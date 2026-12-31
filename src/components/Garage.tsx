import { useEffect, useRef, useState, type ReactNode } from 'react';
import { achievement } from '../game/achievements';
import { AVATAR_TIERS } from '../game/avatarTiers';
import { roman } from '../game/challenges';
import { FULLY_UPGRADED } from '../game/equipment';
import {
  COLORS, followLevel, gearOf, HAIR_COLORS, HAIR_STYLES, isLocked, lockedOption, lookOf, pick, renameOutfit, saveOutfit, SKINS, SLOTS, wearOutfit,
  type Cosmetics, type Feats, type Gear, type Look, type Option, type Self, type Slot,
} from '../game/look';
import { MAX_LEVEL, STAR_XP } from '../game/xp';
import { useGame } from '../store/gameStore';
import { speedLabel } from '../units';
import { Achievements, progressText } from './Achievements';
import { Avatar } from './Avatar';
import { PartPicture } from './PartPicture';
import { speedAtFtp, UpgradeLadder } from './BikeUpgrades';
import { Segmented } from './Segmented';

type Section = 'bike' | 'kit' | 'you' | 'effects' | 'outfits';
const SECTIONS: { value: Section; label: string }[] = [
  { value: 'bike', label: 'Bike' },
  { value: 'kit', label: 'Kit' },
  { value: 'you', label: 'You' },
  { value: 'effects', label: 'Effects' },
  { value: 'outfits', label: 'Outfits' },
];
/** What's chosen together: one tab, with a row of choices for each of its slots, and what's only on or off. */
interface Part {
  name: string;
  slots: Slot[];
  switches?: Slot[];
}
const one = (slot: Slot): Part => ({ name: SLOTS[slot].name, slots: [slot] });
const PARTS: Partial<Record<Section, Part[]>> = {
  bike: [{ name: 'Frame', slots: ['frame', 'paint'] }, { ...one('wheels'), switches: ['tanWalls', 'rearDisc', 'frontDisc'] }, one('tape'), one('chain')],
  kit: [
    { name: 'Jersey', slots: ['kit', 'accent', 'design', 'sleeves'] },
    { name: 'Headwear', slots: ['head', 'glasses'] },
    { name: 'Footwear', slots: ['shoes', 'socks'] },
  ],
  effects: (['glow', 'wings', 'sparkles', 'trail'] as const).map(one),
};

/** The rider and bike: how they look, what makes the bike fast, and the titles along the way. */
export function GarageScreen() {
  return (
    <main className="app">
      <LookPicker />
      <Achievements />
      <Upgrades />
      <Titles />
    </main>
  );
}

/** Where riders choose how they and their bike look. Things not earned yet can be tried on, but not worn. */
function LookPicker() {
  const profile = useGame((s) => s.profile);
  const { cosmetics } = profile;
  const { level } = profile.levels;
  const feats: Feats = { level, achievements: profile.achievements };
  const updateProfile = useGame((s) => s.updateProfile);
  const [section, setSection] = useState<Section>('bike');
  /** the part last looked at in each section */
  const [open, setOpen] = useState<Partial<Record<Section, Part>>>({});
  const { hideLocked } = profile.settings;
  /** what's on just to see it, over what the rider wears */
  const [trying, setTrying] = useState<Partial<Record<Slot, string>>>({});

  const change = (next: Cosmetics) => {
    setTrying({});
    updateProfile({ cosmetics: next });
  };
  /** Put a choice on, or try it on if it's still to be earned. */
  const choose = (slot: Slot, id: string, locked: boolean) => {
    const { [slot]: was, ...rest } = trying;
    // tapping what's being tried on takes it off again
    if (locked) return setTrying(was === id ? rest : { ...rest, [slot]: id });
    setTrying(rest);
    updateProfile({ cosmetics: pick(cosmetics, level, slot, id) });
  };
  const setSelf = (patch: Partial<Self>) => change({ ...cosmetics, self: { ...cosmetics.self, ...patch } });

  const parts = PARTS[section];
  const part = open[section] ?? parts?.[0];
  const gear = gearOf(cosmetics, level);
  const look = { ...lookOf(cosmetics, level), ...trying } as Look;
  const tried = [...new Set((Object.keys(trying) as Slot[]).map((s) => lockedOption(s, trying[s]!, feats)).filter((o) => o !== null))];
  const toEarn = tried.length === 1 && tried[0].earn && achievement(tried[0].earn);

  return (
    <div className="garage">
      <section className="card garage-stage" aria-label="Your rider">
        <Avatar look={look} idleSpin turnable inRoom width={520} />
        <div className="garage-status" role="status">
          {tried.length ? (
            <>
              <span>
                🔒 <strong>{tried.length > 1 ? 'Trying on:' : tried[0].name}</strong>{' '}
                {tried.length > 1 ? (
                  tried.map((o) => `${o.name} (${o.earn ? achievement(o.earn).name : `level ${o.level}`})`).join(', ')
                ) : toEarn ? (
                  <>
                    · {toEarn.how} {toEarn.need > 1 && <span className="muted">({progressText(toEarn, toEarn.have(profile, Date.now()), profile.settings.speedUnit)})</span>}
                  </>
                ) : (
                  `· level ${tried[0].level}`
                )}
              </span>
              <button className="btn small" onClick={() => setTrying({})}>
                Take {tried.length > 1 ? 'them' : 'it'} off
              </button>
            </>
          ) : cosmetics.gear ? (
            <>
              <span className="muted">This is your own look. New gear waits here until you put it on.</span>
              <button className="btn small ghost" onClick={() => confirm('Go back to the gear that comes with your level? Saved outfits stay.') && change(followLevel(cosmetics))}>
                Follow my level
              </button>
            </>
          ) : (
            <span className="muted">This is the gear that comes with your level. It changes as you level up, until you choose your own.</span>
          )}
        </div>
      </section>

      <section className="card garage-parts">
        <Segmented label="Garage section" value={section} options={SECTIONS} onPick={setSection} />
        {parts && part && (
          <>
            <div className={`part-tabs ${parts.length % 3 ? 'four' : ''}`} role="radiogroup" aria-label="Part">
              {parts.map((p) => (
                <button key={p.name} role="radio" aria-checked={p.name === part.name} className={`part-tab ${p.name === part.name ? 'active' : ''}`} onClick={() => setOpen({ ...open, [section]: p })}>
                  <span className="muted small">{p.name}</span>
                  {summary(p, look).map((n) => (
                    <strong key={n}>{n}</strong>
                  ))}
                </button>
              ))}
            </div>
            <div className="part-bar">
              {part.switches?.map((s) => {
                const locked = lockedOption(s, 'on', feats);
                const on = look[s] === 'on';
                if (locked && hideLocked) return null;
                return (
                  <button key={s} className={`chip ${on ? (locked ? 'trying' : 'active') : ''}`} aria-pressed={on} onClick={() => choose(s, on && !locked ? 'off' : 'on', !!locked)}>
                    {SLOTS[s].name} {locked && <span className="small">🔒 Lv {locked.level}</span>}
                  </button>
                );
              })}
              <label className="toggle small">
                <input type="checkbox" checked={hideLocked} onChange={(e) => (setTrying({}), updateProfile({ settings: { ...profile.settings, hideLocked: e.target.checked } }))} />
                Hide locked
              </label>
            </div>
            {part.slots.map((s) => (
              <SlotPicker key={s} slot={s} title={part.slots.length > 1} look={look} worn={gear} feats={feats} hideLocked={hideLocked} onPick={(id, locked) => choose(s, id, locked)} />
            ))}
          </>
        )}
        {section === 'bike' && <p className="muted small">Looks never change your speed. That comes from your bike upgrades, whatever you ride here.</p>}
        {section === 'you' && (
          <>
            <Row name="Skin">
              {SKINS.map((c, i) => (
                <Swatch key={c} color={c} label={`Skin tone ${i + 1} of ${SKINS.length}`} on={cosmetics.self.skin === c} onPick={() => setSelf({ skin: c })} />
              ))}
            </Row>
            <Row name="Hair">
              {HAIR_STYLES.map((h) => (
                <button key={h.id} className={`chip ${cosmetics.self.hairStyle === h.id ? 'active' : ''}`} aria-pressed={cosmetics.self.hairStyle === h.id} onClick={() => setSelf({ hairStyle: h.id })}>
                  {h.name}
                </button>
              ))}
            </Row>
            <Row name="Hair color">
              {HAIR_COLORS.map((c) => (
                <Swatch key={c.id} color={c.id} label={c.name} on={cosmetics.self.hair === c.id} onPick={() => setSelf({ hair: c.id })} />
              ))}
            </Row>
          </>
        )}
        {section === 'outfits' && <Outfits cosmetics={cosmetics} level={level} onChange={change} />}
      </section>
    </div>
  );
}

function Row({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <div className="garage-row" role="group" aria-label={name}>
      <div className="garage-row-name">
        {name} {note && <span className="muted small">{note}</span>}
      </div>
      <div className="garage-options">{children}</div>
    </div>
  );
}

function Swatch({ color, label, on, onPick }: { color: string; label: string; on: boolean; onPick: () => void }) {
  return <button className={`swatch ${on ? 'selected' : ''}`} style={{ background: color }} aria-label={label} title={label} aria-pressed={on} onClick={onPick} />;
}

/** What a part is set to, in words. */
const choiceName = (slot: Slot, id: string) => (SLOTS[slot].options as Option[]).find((o) => o.id === id)?.name ?? COLORS.find((c) => c.id === id)?.name ?? '';

/** What a part is set to, in a line or two. */
function summary({ slots }: Part, look: Look): string[] {
  const names = slots
    .slice(0, 2)
    .filter((s) => look[s] !== 'none')
    .map((s) => {
      const name = choiceName(s, look[s]);
      // "White" alone could be either
      return (s === 'shoes' || s === 'socks') && !name.endsWith(s) ? `${name} ${s}` : name;
    });
  return [...new Set(names)];
}

/** Every choice for a slot: plain colors, then a picture of each of the others on the rider's own bike or kit. */
function SlotPicker({ slot, title, look, worn, feats, hideLocked, onPick }: { slot: Slot; title: boolean; look: Look; worn: Gear; feats: Feats; hideLocked: boolean; onPick: (id: string, locked: boolean) => void }) {
  const { name, colors } = SLOTS[slot];
  const options = SLOTS[slot].options as Option[];
  const locked = options.filter((o) => isLocked(o, feats));
  const shown = hideLocked ? options.filter((o) => !locked.includes(o)) : options;
  const next = locked.find((o) => o.level);
  const strip = useRef<HTMLDivElement>(null);
  // on a phone the pictures are in one row that scrolls: start at the one that's on
  useEffect(() => {
    const row = strip.current;
    const on = row?.querySelector<HTMLElement>('.active');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, []);
  return (
    <div className="part-choices" role="group" aria-label={name}>
      {(title || locked.length > 0) && (
        <div className="part-note">
          {title && <strong>{name}</strong>}
          {locked.length > 0 && (
            <span className="small muted">
              {locked.length} still to earn{next && `. Next: ${next.name}, level ${next.level}`}
            </span>
          )}
        </div>
      )}
      {colors && (
        <div className="garage-options">
          {COLORS.map((c) => (
            <Swatch key={c.id} color={c.id} label={c.name} on={look[slot] === c.id} onPick={() => onPick(c.id, false)} />
          ))}
        </div>
      )}
      {shown.length > 0 && (
        <div className="part-strip" ref={strip}>
          {shown.map((o) => {
            const no = locked.includes(o);
            return (
              <button key={o.id} className={`part-card ${worn[slot] === o.id ? 'active' : ''} ${no ? 'locked' : ''} ${no && look[slot] === o.id ? 'trying' : ''}`} aria-pressed={look[slot] === o.id} onClick={() => onPick(o.id, no)}>
                <PartPicture look={{ ...look, [slot]: o.id } as Look} slot={slot} swatch={o.swatch} />
                <span className="part-name">{o.name}</span>
                {no && <span className="lock">{o.earn ? achievement(o.earn).icon : `🔒 Lv ${o.level}`}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Outfits({ cosmetics, level, onChange }: { cosmetics: Cosmetics; level: number; onChange: (c: Cosmetics) => void }) {
  const same = (a: Gear, b: Gear) => (Object.keys(a) as Slot[]).every((s) => a[s] === b[s]);
  const gear = gearOf(cosmetics, level);
  return (
    <>
      <p className="muted small">Save what you have on, to change back to it with one tap.</p>
      {cosmetics.outfits.map((o, i) => (
        <div key={i} className="outfit">
          {o ? <Avatar look={{ ...o.gear, ...cosmetics.self }} width={120} /> : <div className="outfit-empty">Empty</div>}
          <div className="outfit-body">
            {o ? (
              <input value={o.name} maxLength={24} aria-label={`Name of outfit ${i + 1}`} onChange={(e) => onChange(renameOutfit(cosmetics, i, e.target.value))} />
            ) : (
              <strong>Outfit {i + 1}</strong>
            )}
            <div className="row">
              {o && (
                <button className="btn small primary" disabled={same(o.gear, gear)} onClick={() => onChange(wearOutfit(cosmetics, i))}>
                  {same(o.gear, gear) ? 'Wearing it' : 'Wear'}
                </button>
              )}
              {(!o || !same(o.gear, gear)) && (
                <button className="btn small" onClick={() => (!o || confirm(`Replace "${o.name}" with what you have on now?`)) && onChange(saveOutfit(cosmetics, level, i, o?.name ?? `Outfit ${i + 1}`))}>
                  {o ? 'Replace' : 'Save what I have on'}
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function Upgrades() {
  const profile = useGame((s) => s.profile);
  const { level } = profile.levels;
  return (
    <div className="card">
      <h3>Bike upgrades</h3>
      <p className="muted small">
        Each upgrade makes the same watts go faster. At your FTP ({profile.ftp} W) you ride{' '}
        <strong>
          {speedAtFtp(profile, level).toFixed(1)} {speedLabel(profile.settings.speedUnit)}
        </strong>
        {level < FULLY_UPGRADED && `; fully upgraded, ${speedAtFtp(profile, FULLY_UPGRADED).toFixed(1)} ${speedLabel(profile.settings.speedUnit)}`}.
      </p>
      <UpgradeLadder level={level} />
    </div>
  );
}

function Titles() {
  const profile = useGame((s) => s.profile);
  const { level } = profile.levels;
  /** the rider in the gear of a level, whatever they have on */
  const lookAt = (l: number) => lookOf(followLevel(profile.cosmetics), l);
  return (
    <div className="card">
      <h3>Titles</h3>
      <p className="muted small">
        Lifetime XP {Math.floor(profile.levels.totalXp).toLocaleString()} · Rank {profile.promotions.length ? roman(profile.promotions.length) : '–'} ({profile.promotions.length} training block{profile.promotions.length === 1 ? '' : 's'} completed)
      </p>
      <div className="tier-gallery">
        {AVATAR_TIERS.map((t) => {
          const unlocked = level >= t.minLevel;
          return (
            <div key={t.title} className={`tier-card ${unlocked ? '' : 'locked'}`}>
              <Avatar look={lookAt(t.minLevel)} width={150} />
              <div className="tier-title">
                {unlocked ? '' : '🔒 '}
                {t.title}
              </div>
              <div className="muted small">{t.minLevel === MAX_LEVEL ? `Level ${t.minLevel}, then a star every ${STAR_XP.toLocaleString()} XP` : `Level ${t.minLevel}+`}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
