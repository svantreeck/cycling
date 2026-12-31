import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** shown instead once something inside has broken */
  fallback: ReactNode;
  onError?: (e: unknown) => void;
}

/** Keeps a part of the app that breaks from taking the rest down with it. */
export class Guard extends Component<Props, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(e: unknown) {
    console.error(e);
    this.props.onError?.(e);
  }

  render() {
    return this.state.broken ? this.props.fallback : this.props.children;
  }
}

/** The whole app broke. Everything up to the last few seconds is saved, a ride under way included. */
export function Broken() {
  return (
    <div className="broken" role="alert">
      <h2>Something went wrong</h2>
      <p>Your progress is saved, and so is any ride you were on. Reload to continue.</p>
      <button className="press yellow" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
