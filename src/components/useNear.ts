import { useEffect, useState, type RefObject } from 'react';

/** Can this be seen, or as good as? 3D pictures are only drawn where someone may look at them. */
export function useNear(ref: RefObject<Element | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const sight = new IntersectionObserver((all) => setNear(all[all.length - 1].isIntersecting), { rootMargin: '250px' });
    sight.observe(ref.current);
    return () => sight.disconnect();
  }, [ref]);
  return near;
}
