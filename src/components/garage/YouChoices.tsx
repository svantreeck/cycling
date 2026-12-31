import { HAIR_COLORS, HAIR_STYLES, SKINS, type Look, type Self } from '../../game/look';
import { Fit } from '../../look/Fit';
import { PartPicture } from '../PartPicture';
import { Color, Colors } from './Colors';

export const YOU = ['Skin', 'Hair', 'Hair color'];

/** The rider themselves. That's theirs from the start, and stays when their gear changes. */
export function YouChoices({ part, look, onChange }: { part: string; look: Look; onChange(self: Partial<Self>): void }) {
  if (part === 'Skin')
    return (
      <Colors label="Skin" big>
        {SKINS.map((c, i) => (
          <Color key={c} color={c} name={`Skin tone ${i + 1} of ${SKINS.length}`} on={look.skin === c} onPick={() => onChange({ skin: c })} />
        ))}
      </Colors>
    );
  if (part === 'Hair color')
    return (
      <Colors label="Hair color" big>
        {HAIR_COLORS.map((c) => (
          <Color key={c.id} color={c.id} name={c.name} on={look.hair === c.id} onPick={() => onChange({ hair: c.id })} />
        ))}
      </Colors>
    );
  return (
    <div className="picks" role="group" aria-label="Hair">
      {HAIR_STYLES.map((h) => (
        <button key={h.id} className="pick" aria-pressed={look.hairStyle === h.id} onClick={() => onChange({ hairStyle: h.id })}>
          {/* there's little to be seen of it under a helmet */}
          <PartPicture look={{ ...look, hairStyle: h.id, head: 'cap' }} slot="head" />
          <Fit>{h.name}</Fit>
        </button>
      ))}
    </div>
  );
}
