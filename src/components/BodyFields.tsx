import { useEffect, useState } from 'react';
import { useGame } from '../store/gameStore';
import { cmToFtIn, ftInToCm, kgToLb, lbToKg } from '../units';

/** Height and weight, in feet/inches and pounds or centimeters and kilograms. Saved as you type valid values. */
export function BodyFields() {
  const { profile, updateProfile } = useGame();
  const metric = profile.settings.bodyUnit === 'metric';
  const { ft, inch } = cmToFtIn(profile.heightCm);
  const shown = metric
    ? { a: String(Math.round(profile.heightCm)), b: '', w: String(Math.round(profile.weightKg)) }
    : { a: String(ft), b: String(inch), w: String(Math.round(kgToLb(profile.weightKg))) };
  const [draft, setDraft] = useState(shown);
  // Re-sync when the units switch or the profile changes elsewhere (e.g. an import).
  useEffect(() => setDraft(shown), [metric, profile.heightCm, profile.weightKg]);

  const commit = (next: typeof draft) => {
    setDraft(next);
    // An empty box isn't a value yet (the rider is mid-edit): save nothing from it.
    const heightCm = next.a === '' || (!metric && next.b === '') ? NaN : metric ? +next.a : ftInToCm(+next.a, +next.b);
    const weightKg = next.w === '' ? NaN : metric ? +next.w : lbToKg(+next.w);
    const ok = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi;
    const patch: { heightCm?: number; weightKg?: number } = {};
    if (ok(heightCm, 120, 230) && (metric || ok(+next.b, 0, 11))) patch.heightCm = heightCm;
    if (ok(weightKg, 30, 200)) patch.weightKg = weightKg;
    // Only save what changed: re-deriving from rounded inputs would otherwise nudge the stored value.
    if (patch.heightCm != null && Math.abs(patch.heightCm - profile.heightCm) < (metric ? 0.5 : 1.27)) delete patch.heightCm;
    if (patch.weightKg != null && Math.abs(patch.weightKg - profile.weightKg) < (metric ? 0.5 : 0.23)) delete patch.weightKg;
    if (Object.keys(patch).length) updateProfile(patch);
  };
  const field = (key: keyof typeof draft, unit: string, min: number, max: number, label: string) => (
    <span className="body-field">
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label}
        value={draft[key]}
        onChange={(e) => commit({ ...draft, [key]: e.target.value })}
        onBlur={() => setDraft(shown)}
      />
      <span className="unit">{unit}</span>
    </span>
  );

  return (
    <div className="setting body">
      <div>
        Height &amp; weight
        <div className="muted small">Sets your speed: heavier riders carry more momentum, bigger riders push more air.</div>
      </div>
      <div className="body-row">
        {metric ? field('a', 'cm', 120, 230, 'Height in centimeters') : (
          <>
            {field('a', 'ft', 4, 7, 'Height, feet')}
            {field('b', 'in', 0, 11, 'Height, inches')}
          </>
        )}
        {field('w', metric ? 'kg' : 'lb', metric ? 30 : 66, metric ? 200 : 440, metric ? 'Weight in kilograms' : 'Weight in pounds')}
        <div className="segmented" role="radiogroup" aria-label="Height and weight units">
          {(['imperial', 'metric'] as const).map((u) => (
            <button
              key={u}
              role="radio"
              aria-checked={profile.settings.bodyUnit === u}
              className={profile.settings.bodyUnit === u ? 'active' : ''}
              onClick={() => updateProfile({ settings: { ...profile.settings, bodyUnit: u } })}
            >
              {u === 'imperial' ? 'ft · lb' : 'cm · kg'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
