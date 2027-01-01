import { useCallback, useRef } from 'react';

export function useRequestKey(): (body: object) => string {
  const keys = useRef(new Map<string, string>());
  return useCallback((body) => {
    const text = JSON.stringify(body);
    const key = keys.current.get(text) ?? crypto.randomUUID();
    keys.current.set(text, key);
    return key;
  }, []);
}
