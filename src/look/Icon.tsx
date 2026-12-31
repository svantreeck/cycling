/** The few signs the font doesn't have, drawn so that they look the same on every device. */

/** filled shapes, on a square of 24 */
const SHAPES = {
  up: 'M12 4.5L21.5 19.5H2.5Z',
  down: 'M12 19.5L2.5 4.5H21.5Z',
  next: 'M20 12L5 21V3Z',
  back: 'M4 12L19 3V21Z',
  pause: 'M5 3H10V21H5ZM14 3H19V21H14Z',
  star: 'M12 2L15 8.9L22.4 9.6L16.8 14.5L18.5 21.8L12 18L5.5 21.8L7.2 14.5L1.6 9.6L9 8.9Z',
  lock: 'M5 10V8A7 7 0 0 1 19 8V10H21V22H3V10ZM8.4 10H15.6V8A3.6 3.6 0 0 0 8.4 8Z',
  heart: 'M12 21.5C4.5 15.6 1 12 1 7.6 1 4.4 3.4 2 6.5 2 8.8 2 10.9 3.2 12 5.1 13.1 3.2 15.2 2 17.5 2 20.6 2 23 4.4 23 7.6 23 12 19.5 15.6 12 21.5Z',
} as const;
/** and lines, with how thick they are */
const LINES = {
  menu: ['M3.5 6.5H20.5M3.5 12H20.5M3.5 17.5H20.5', 2.8],
  close: ['M4.5 4.5L19.5 19.5M19.5 4.5L4.5 19.5', 2.8],
  check: ['M3.5 12.8L9.5 18.8L20.5 5.5', 4],
  undo: ['M8.5 3L3 8.5L8.5 14M3.5 8.5H14.5A6 6 0 0 1 14.5 20.5H8', 3],
  /** a road that goes off to the left */
  turn: ['M19.5 22.5V14Q19.5 8.5 14 8.5H4M10 2L3.5 8.5L10 15', 4],
  /** and one that goes on */
  ahead: ['M12 22.5V4M5 10.5L12 3.5L19 10.5', 4],
} as const;

export type IconName = keyof typeof SHAPES | keyof typeof LINES;

export function Icon({ name, flip = false }: { name: IconName; /** left for right */ flip?: boolean }) {
  const line = name in LINES ? LINES[name as keyof typeof LINES] : null;
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill={line ? 'none' : 'currentColor'} style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      {line ? <path d={line[0]} stroke="currentColor" strokeWidth={line[1]} strokeLinecap={name === 'menu' || name === 'close' ? 'round' : 'butt'} /> : <path d={SHAPES[name as keyof typeof SHAPES]} fillRule="evenodd" />}
    </svg>
  );
}

/** Done: a tick on a disc. */
export const Tick = () => (
  <span className="disc tick" aria-hidden="true">
    <Icon name="check" />
  </span>
);
