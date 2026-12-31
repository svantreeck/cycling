import { Children, type ReactNode } from 'react';

export function Colors({ label, big, children }: { label: string; /** there's nothing beside them */ big?: boolean; children: ReactNode }) {
  const many = Children.count(children);
  return (
    <div className="colors" role="group" aria-label={label} data-big={big || undefined} style={{ '--many': many, '--half': Math.ceil(many / 2) }}>
      {children}
    </div>
  );
}

export function Color({ color, name, on, onPick }: { color: string; name: string; on: boolean; onPick(): void }) {
  return <button className="color" style={{ background: color }} aria-label={name} title={name} aria-pressed={on} onClick={onPick} />;
}
