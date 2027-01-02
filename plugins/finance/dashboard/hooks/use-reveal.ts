import { useRef } from 'react';

export function useReveal<T extends HTMLElement>() {
  const target = useRef<T>(null);
  const reveal = (): void => {
    const folded = target.current?.closest('details');
    if (folded) folded.open = true;
    target.current?.focus();
  };
  return { target, reveal };
}
