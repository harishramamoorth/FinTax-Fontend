import { useCallback, useRef } from 'react';

/**
 * Ignore out-of-date responses.
 *   const latest = useLatestGuard();
 *   const isLatest = latest();          // call right before the request
 *   const data = await fetchSomething();
 *   if (isLatest()) setState(data);     // false if a newer request started meanwhile
 */
export function useLatestGuard() {
  const counter = useRef(0);
  return useCallback(() => {
    const id = ++counter.current;
    return () => id === counter.current;
  }, []);
}
