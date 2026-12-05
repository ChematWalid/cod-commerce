import { useEffect, useRef, useState } from 'react';

/**
 * `value` after it has stayed the same (by its JSON text) for `delayMs`, so a form asks the server once the agent
 * pauses, not on every key. Returns the first value at once.
 */
export function useDebounced<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  const latest = useRef(value);
  latest.current = value;
  const key = JSON.stringify(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(latest.current);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [key, delayMs]);
  return settled;
}
