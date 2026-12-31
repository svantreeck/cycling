/** What there is to set about the rider, how rides feel, and how they look. */
import { Fragment } from 'react';
import { crashText, lastCrashes } from '../../crashes';
import { isIOS } from '../../device';
import { autoLevel, CLIMB_FEEL_STEPS, GRAPHICS, type GraphicsQuality, type Settings } from '../../settings';
import { useGame } from '../../store/gameStore';
import { DEFAULT_NAME } from '../../store/persistence';
import { Choices } from '../../look/Choices';
import { FTP, HEIGHT, WEIGHT } from './measures';
import { Dial, OnOff, Row } from './rows';

function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const settings = useGame((s) => s.profile.settings);
  const { updateProfile } = useGame.getState();
  return [settings, (patch) => updateProfile({ settings: { ...settings, ...patch } })];
}

export const SPEED_UNITS = [
  { value: 'mph' as const, label: 'Miles per hour' },
  { value: 'kmh' as const, label: 'Kilometers per hour' },
];
export const BODY_UNITS = [
  { value: 'imperial' as const, label: 'Feet and pounds' },
  { value: 'metric' as const, label: 'Centimeters and kilos' },
];

export function WeightAndHeight() {
  const { weightKg, heightCm } = useGame((s) => s.profile);
  const { bodyUnit } = useGame((s) => s.profile.settings);
  const { updateProfile } = useGame.getState();
  return (
    <>
      <Dial name="Weight" value={weightKg} as={WEIGHT[bodyUnit]} onPick={(weightKg) => updateProfile({ weightKg })} />
      <Dial name="Height" value={heightCm} as={HEIGHT[bodyUnit]} say="Weight and height set how fast your watts make you." onPick={(heightCm) => updateProfile({ heightCm })} />
    </>
  );
}

export function RiderRows() {
  const { name, ftp, weightKg } = useGame((s) => s.profile);
  const { updateProfile } = useGame.getState();
  const [{ bodyUnit }, set] = useSettings();
  return (
    <>
      <Row name="Name">
        <input
          className="set-field"
          aria-label="Name"
          autoComplete="off"
          enterKeyHint="done"
          value={name}
          onChange={(e) => updateProfile({ name: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={() => updateProfile({ name: name.trim() || DEFAULT_NAME })}
        />
      </Row>
      <Dial name="FTP" value={ftp} as={FTP} side={(w) => `${(w / weightKg).toFixed(1)} W/kg`} say="Every workout is built on it. The Ramp Test finds it." onPick={(ftp) => updateProfile({ ftp })} />
      <WeightAndHeight />
      <Row name="Measured in">
        <Choices label="Measured in" value={bodyUnit} options={BODY_UNITS} onPick={(bodyUnit) => set({ bodyUnit })} />
      </Row>
    </>
  );
}

const WEDGE = { w: 544, h: 64, rise: 60 };
const wedge = (share: number) => `M0 ${WEDGE.h}L${WEDGE.w} ${WEDGE.h - WEDGE.rise * share}V${WEDGE.h}Z`;

export function RidingRows() {
  const [{ climbFeel, speedUnit, ghost }, set] = useSettings();
  return (
    <>
      <Row name="Climb feel" say={`A 10% climb feels like ${+(climbFeel * 10).toFixed(1)}% when you're shifting. Workouts hold your watts on any hill.`}>
        <Choices label="Climb feel" value={climbFeel} options={CLIMB_FEEL_STEPS.map((f) => ({ value: f, label: `${f * 100}%` }))} onPick={(climbFeel) => set({ climbFeel })} />
        <svg className="feel-wedge" viewBox={`0 0 ${WEDGE.w} ${WEDGE.h}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={wedge(1)} fill="var(--track)" />
          <path d={wedge(climbFeel)} fill="var(--climb)" />
        </svg>
      </Row>
      <Row name="Speed">
        <Choices label="Speed" value={speedUnit} options={SPEED_UNITS} onPick={(speedUnit) => set({ speedUnit })} />
      </Row>
      <OnOff
        name="Ghost rider"
        on={ghost}
        say={ghost ? 'Rides your best time beside you, on climbs, on sprints and around the lap.' : 'You only see how many seconds you are ahead of your best time, or behind it.'}
        onPick={(ghost) => set({ ghost })}
      />
    </>
  );
}

const LOOKS: Record<GraphicsQuality, string> = {
  auto: `Starts on ${autoLevel() === 'high' ? 'High' : 'Ultra'} and eases off if your device can't keep up.`,
  low: 'Saves battery on older tablets.',
  medium: 'Adds shadows, grass and moving clouds.',
  high: 'Looks like Ultra, drawn at 77% and sharpened up. Less work for the graphics.',
  ultra: 'Everything: glowing lights, softer shade and mirrored water.',
};
const FULL_SPEED = isIOS() ? 'Full speed is 60.' : "Full speed is 60 to 120, by your screen. If your graphics can't keep that up evenly, it draws fewer.";

export function PictureRows() {
  const [{ sky, graphics, smooth, fps }, set] = useSettings();
  const crashes = lastCrashes();
  return (
    <>
      <Row name="Sky">
        <Choices
          label="Sky"
          value={sky}
          options={[
            { value: 'dusk', label: 'Dusk' },
            { value: 'day', label: 'Day' },
          ]}
          onPick={(sky) => set({ sky })}
        />
      </Row>
      <Row name="Graphics" say={LOOKS[graphics]}>
        <Choices label="Graphics" value={graphics} options={GRAPHICS.map((g) => ({ value: g, label: g[0].toUpperCase() + g.slice(1) }))} onPick={(graphics) => set({ graphics })} />
      </Row>
      {isIOS() && graphics !== 'low' && graphics !== 'medium' && (
        <OnOff
          name="Smooth edges"
          on={smooth}
          say={smooth ? 'Softens jagged edges, such as on far-off bends.' : 'Less work for the graphics, but edges far off look jagged.'}
          onPick={(smooth) => set({ smooth })}
        />
      )}
      <OnOff
        name="Frame rate on screen"
        on={fps}
        say={fps && `How many pictures a second the ride draws, with the average and the slowest 1% so far, and how long each takes the app and the graphics. ${FULL_SPEED}`}
        onPick={(fps) => set({ fps })}
      />
      {crashes.length > 0 && (
        <Row
          name={crashes.length > 1 ? 'The last times it stopped' : 'The last time it stopped'}
          say={crashes.map((c, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {crashText(c)}
            </Fragment>
          ))}
        />
      )}
    </>
  );
}
