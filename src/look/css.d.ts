import 'react';

/** the values that style sheets get from a component */
declare module 'react' {
  interface CSSProperties {
    [value: `--${string}`]: string | number | undefined;
  }
}
