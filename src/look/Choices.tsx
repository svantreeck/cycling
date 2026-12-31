import type { CSSProperties, ReactNode } from 'react';

export interface Choice<T> {
  value: T;
  label: ReactNode;
  /** if the label alone doesn't say */
  name?: string;
  style?: CSSProperties;
}

/** Some choices in a row, or a stack, of which one is picked: the white one. */
export function Choices<T extends string | number | boolean>({ label, value, options, onPick, className = '' }: { label: string; value: T | null; options: Choice<T>[]; onPick(v: T): void; className?: string }) {
  return (
    <div className={`choices ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} role="radio" aria-checked={value === o.value} aria-label={o.name} style={o.style} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
