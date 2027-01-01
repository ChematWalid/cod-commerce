import { type RefObject, useRef } from 'react';

export function useFocusOnceEnded(heading: RefObject<HTMLElement | null>) {
  const hasEnded = useRef(false);
  return {
    finalFocus: (): HTMLElement | true => (hasEnded.current ? (heading.current ?? true) : true),
    markEnded: (): void => {
      hasEnded.current = true;
    },
  };
}
