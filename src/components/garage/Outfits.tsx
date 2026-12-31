import { useState, type ReactNode } from 'react';
import { followLevel, gearOf, lookOf, renameOutfit, saveOutfit, wearOutfit, type Cosmetics, type Gear, type Look, type Slot } from '../../game/look';
import { Sure } from '../../look/Sure';
import { Avatar } from '../Avatar';

const same = (a: Gear, b: Gear) => (Object.keys(a) as Slot[]).every((s) => a[s] === b[s]);

/** What comes with the rider's level, and looks of their own to change back to. */
export function Outfits({ cosmetics, level, onChange }: { cosmetics: Cosmetics; level: number; onChange(c: Cosmetics): void }) {
  /** which one asks whether they're sure, 0 being their level's */
  const [asking, setAsking] = useState<number | null>(null);
  const { outfits, gear: own, self } = cosmetics;
  const gear = gearOf(cosmetics, level);
  const saved = outfits.some((o) => o && same(o.gear, gear));
  const done = (c: Cosmetics) => (setAsking(null), onChange(c));
  const follow = () => done(followLevel(cosmetics));
  return (
    <ul className="wardrobe" aria-label="Outfits">
      <Outfit look={lookOf(followLevel(cosmetics), level)} on={!own} ask={asking === 0 && { question: "Change into your level's gear? What you have on isn't saved as an outfit.", yes: 'Change', onYes: follow, onNo: () => setAsking(null) }}>
        <h2>Your level's gear</h2>
        {own ? (
          // what they've put together would be gone
          <Buttons wear={() => (saved ? follow() : setAsking(0))} />
        ) : (
          <p>New gear goes on by itself as you level up, until you choose something.</p>
        )}
      </Outfit>
      {outfits.map((o, i) => {
        const on = !!own && !!o && same(o.gear, gear);
        const save = () => done(saveOutfit(cosmetics, level, i, o?.name ?? `Outfit ${i + 1}`));
        return (
          <Outfit key={i} look={o && { ...o.gear, ...self }} on={on} ask={asking === i + 1 && { question: `Replace "${o?.name}" with what you have on now?`, yes: 'Replace it', onYes: save, onNo: () => setAsking(null) }}>
            {o ? <input value={o.name} maxLength={24} aria-label={`Name of outfit ${i + 1}`} onChange={(e) => onChange(renameOutfit(cosmetics, i, e.target.value))} /> : <h2>Outfit {i + 1}</h2>}
            {on ? <p>Wearing it</p> : o ? <Buttons wear={() => done(wearOutfit(cosmetics, i))} replace={() => setAsking(i + 1)} /> : <Buttons save={save} />}
          </Outfit>
        );
      })}
    </ul>
  );
}

function Outfit({ look, on, ask, children }: { look: Look | null; on: boolean; ask: false | { question: string; yes: string; onYes(): void; onNo(): void }; children: ReactNode }) {
  return (
    <li className={on ? 'outfit white' : 'outfit'} data-empty={!look || undefined}>
      {ask ? (
        <Sure yes={ask.yes} onYes={ask.onYes} onNo={ask.onNo}>
          {ask.question}
        </Sure>
      ) : (
        <>
          {look && <Avatar look={look} width={160} />}
          {children}
        </>
      )}
    </li>
  );
}

function Buttons({ wear, replace, save }: { wear?(): void; replace?(): void; save?(): void }) {
  return (
    <div className="outfit-do">
      {wear && (
        <button className="press yellow" onClick={wear}>
          Wear it
        </button>
      )}
      {replace && (
        <button className="press" onClick={replace}>
          Replace
        </button>
      )}
      {save && (
        <button className="press" onClick={save}>
          Save what I have on
        </button>
      )}
    </div>
  );
}
