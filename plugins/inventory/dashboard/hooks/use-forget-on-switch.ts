import { useEffect, useRef } from 'react';

export function useForgetOnSwitch(storeId: string | undefined, forget: () => void): void {
  const last = useRef(storeId);
  useEffect(() => {
    if (storeId === undefined) return;
    if (last.current !== undefined && last.current !== storeId) forget();
    last.current = storeId;
  }, [storeId, forget]);
}
