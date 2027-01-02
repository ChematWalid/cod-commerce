import { useEffect, useRef } from 'react';

export const keepFocusOn = (elementId: string): void => {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(elementId)?.focus();
  });
};

export function useFocusKeptAfter(change: string | undefined, elementId: string): void {
  const last = useRef(change);
  useEffect(() => {
    if (last.current === change) return;
    last.current = change;
    keepFocusOn(elementId);
  }, [change, elementId]);
}
