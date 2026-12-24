import { type RefObject, useEffect, useRef } from 'react';

/** Whether the component is still on screen, for an answer that comes after browser Back has removed it. */
export function useIsShown(): RefObject<boolean> {
  const isShown = useRef(true);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);
  return isShown;
}
