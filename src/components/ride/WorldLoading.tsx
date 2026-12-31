import { useEffect } from 'react';
import { useGame } from '../../store/gameStore';
import { useLoading, type Loading } from './loading';
import { LoadingBar, LoadingNote } from './LoadingBar';
import './ride.css';

/**
 * What the 3D view says while it builds the world. Before a ride Home shows it, where Start was. During one, when the world is
 * built again, it's shown here.
 */
export function WorldLoading({ share, doing, done, note = '' }: Omit<Loading, 'note'> & { note?: string }) {
  const under = useGame((s) => !!s.ride && !s.held);
  useEffect(() => useLoading.setState({ share, doing, done, note }), [share, doing, done, note]);
  if (done || !under) return null;
  return (
    <div className="loading-again">
      <LoadingBar what="the world" />
      <LoadingNote />
    </div>
  );
}
