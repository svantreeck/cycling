/** FTP, weight and height as they're shown, typed and stepped through, in the rider's units. They're kept in watts, kilograms and centimeters. */
import { cmToFtIn, ftInToCm, kgToLb, lbToKg, type BodyUnit } from '../../units';

export interface Measure {
  unit: string;
  /** for who hears it */
  spoken: string;
  show(v: number): string;
  /** what was typed; null if that's not one */
  read(text: string): number | null;
  /** the next one up or down */
  by(v: number, dir: 1 | -1): number;
  min: number;
  max: number;
}

export const fits = ({ min, max }: Measure, v: number) => v >= min && v <= max;

const number = (text: string) => {
  const n = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(n) ? n : null;
};
/** in whole ones of some unit, of which there are `per` in what's kept */
const whole = (unit: string, spoken: string, [min, max]: [number, number], to = (v: number) => v, from = (n: number) => n): Measure => ({
  unit,
  spoken,
  min,
  max,
  show: (v) => String(Math.round(to(v))),
  read: (text) => {
    const n = number(text);
    return n === null ? null : from(n);
  },
  by: (v, dir) => from(Math.round(to(v)) + dir),
});

const FTP_STEP_W = 5;
export const FTP: Measure = {
  ...whole('W', 'watts', [50, 600]),
  read: (text) => {
    const n = number(text);
    return n === null ? null : Math.round(n);
  },
  // to round numbers, from one a test came to as well
  by: (w, dir) => (dir > 0 ? Math.floor(w / FTP_STEP_W) + 1 : Math.ceil(w / FTP_STEP_W) - 1) * FTP_STEP_W,
};

const KG: [number, number] = [30, 200];
export const WEIGHT: Record<BodyUnit, Measure> = {
  imperial: whole('lb', 'pounds', KG, kgToLb, lbToKg),
  metric: whole('kg', 'kilograms', KG),
};

const CM: [number, number] = [120, 230];
export const HEIGHT: Record<BodyUnit, Measure> = {
  imperial: {
    unit: '',
    spoken: 'feet and inches',
    min: CM[0],
    max: CM[1],
    show: (cm) => {
      const { ft, inch } = cmToFtIn(cm);
      return `${ft}′ ${inch}″`;
    },
    // a phone's number pad has nothing but digits: 510 is 5 feet 10
    read: (text) => {
      const [, ft, inch] = /^(\d)(\d{0,2})$/.exec(text.replace(/\D/g, '')) ?? [];
      return ft && +inch < 12 ? ftInToCm(+ft, +inch) : null;
    },
    by: (cm, dir) => {
      const { ft, inch } = cmToFtIn(cm);
      return ftInToCm(ft, inch + dir);
    },
  },
  metric: whole('cm', 'centimeters', CM),
};
