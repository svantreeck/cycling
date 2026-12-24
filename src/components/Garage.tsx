import { useState, type ReactNode } from 'react';
import { AVATAR_TIERS } from '../game/avatarTiers';
import { roman } from '../game/challenges';
import { FULLY_UPGRADED } from '../game/equipment';
import {
  COLORS, flatColor, followLevel, gearOf, gearReached, HAIR_COLORS, HAIR_STYLES, lockedUntil, lookOf, pick, renameOutfit, saveOutfit, SKINS, SLOTS, wearOutfit,
  type Cosmetics, type Gear, type Option, type Self, type Slot,
} from '../game/look';
import { MAX_LEVEL, STAR_XP } from '../game/xp';
import { useGame } from '../store/gameStore';
import { speedLabel } from '../units';
import { Avatar } from './Avatar';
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
const PARTS: Partial<Record<Section, Slot[]>> = {
  bike: ['frame', 'front', 'rear', 'paint', 'tape'],
  kit: ['head', 'glasses', 'design', 'kit', 'accent', 'socks', 'shoes'],
  effects: ['glow', 'wings', 'sparkles'],
};

/** The rider and bike: how they look, what makes the bike fast, and the titles along the way. */
export function GarageScreen() {
  return (
    <>
      <LookPicker />
      <Upgrades />
      <Titles />
    </>
  );
}

/** Where riders choose how they and their bike look. Things not earned yet can be tried on, but not worn. */
function LookPicker() {
  const cosmetics = useGame((s) => s.profile.cosmetics);
  const level = useGame((s) => s.profile.levels.level);
  const updateProfile = useGame((s) => s.updateProfile);
  const [section, setSection] = useState<Section>('bike');
  const [trying, setTrying] = useState<{ slot: Slot; id: string } | null>(null);

  const change = (next: Cosmetics) => {
    setTrying(null);
    updateProfile({ cosmetics: next });
  };
  const choose = (slot: Slot, id: string) => (lockedUntil(slot, id, level) ? setTrying({ slot, id }) : change(pick(cosmetics, level, slot, id)));
  const setSelf = (patch: Partial<Self>) => change({ ...cosmetics, self: { ...cosmetics.self, ...patch } });

  const gear = gearOf(cosmetics, level);
  const look = { ...lookOf(cosmetics, level), ...(trying ? { [trying.slot]: trying.id } : {}) };
  const tried = trying && (SLOTS[trying.slot].options as Option[]).find((o) => o.id === trying.id);

  return (
    <div className="garage">
      <section className="card garage-stage" aria-label="Your rider">
        <Avatar look={look} idleSpin turnable width={520} />
        <div className="garage-status" role="status">
          {tried ? (
            <>
              <span>
                🔒 <strong>{tried.name}</strong> comes at level {tried.level}
              </span>
              <button className="btn small" onClick={() => setTrying(null)}>
                Take it off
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
            <span className="muted">New gear goes on by itself as you level up, until you choose your own.</span>
          )}
        </div>
      </section>

      <section className="card garage-parts">
        <Segmented label="Garage section" value={section} options={SECTIONS} onPick={(s) => (setTrying(null), setSection(s))} />
        {PARTS[section]?.map((slot) => <SlotPicker key={slot} slot={slot} worn={gear[slot]} trying={trying?.slot === slot ? trying.id : null} level={level} onPick={(id) => choose(slot, id)} />)}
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

function SlotPicker({ slot, worn, trying, level, onPick }: { slot: Slot; worn: string; trying: string | null; level: number; onPick: (id: string) => void }) {
  const { name, colors } = SLOTS[slot];
  const options = SLOTS[slot].options as Option[];
  const color = COLORS.find((c) => c.id === worn);
  return (
    <Row name={name} note={colors ? color?.name : undefined}>
      {colors && COLORS.map((c) => <Swatch key={c.id} color={c.id} label={c.name} on={worn === c.id} onPick={() => onPick(c.id)} />)}
      {options.map((o) => {
        const locked = o.level > level;
        return (
          <button key={o.id} className={`chip ${worn === o.id ? 'active' : ''} ${locked ? 'locked' : ''} ${trying === o.id ? 'trying' : ''}`} aria-pressed={worn === o.id} onClick={() => onPick(o.id)}>
            {colors && <span className="finish" style={{ background: flatColor(o.id) }} />}
            {o.name}
            {locked && <span className="lock">🔒 Lv {o.level}</span>}
          </button>
        );
      })}
    </Row>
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

/** the last title that changes how the rider looks; the ones after it are shown without a picture */
const LAST_LOOK = Math.max(...AVATAR_TIERS.map((t) => t.minLevel).filter((l) => gearReached(l - 1, l).length));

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
        {AVATAR_TIERS.filter((t) => t.minLevel <= LAST_LOOK).map((t) => {
          const unlocked = level >= t.minLevel;
          return (
            <div key={t.title} className={`tier-card ${unlocked ? '' : 'locked'}`}>
              <Avatar look={lookAt(t.minLevel)} width={150} />
              <div className="tier-title">
                {unlocked ? '' : '🔒 '}
                {t.title}
              </div>
              <div className="muted small">Level {t.minLevel}+</div>
            </div>
          );
        })}
      </div>
      <p className="muted small">And for the long haul:</p>
      <div className="tier-gallery">
        {AVATAR_TIERS.filter((t) => t.minLevel > LAST_LOOK).map((t) => (
          <div key={t.title} className="tier-card">
            <div className="tier-title">
              {level >= t.minLevel ? '' : '🔒 '}
              {t.title}
            </div>
            <div className="muted small">{t.minLevel === MAX_LEVEL ? `Level ${t.minLevel}, then a star every ${STAR_XP.toLocaleString()} XP` : `Level ${t.minLevel}+`}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
