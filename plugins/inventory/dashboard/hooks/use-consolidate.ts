import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ConsolidateStockView, LOCATION_ROUTES } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { writeFor } from '../api';
import { runConsolidate } from '../model/locations';
import { useRefreshInventory } from '../queries';
import { useIsShown } from './use-is-shown';
import { useWords } from './use-words';

export function useConsolidate(scope: StoreScope | null, toLocationId: string, onDone: () => void) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const refresh = useRefreshInventory();
  const { say, sayError } = useWords();
  const isShown = useIsShown();
  const run = useMutation({
    mutationFn: () =>
      runConsolidate(
        () => writeFor<ConsolidateStockView>(scope, { path: LOCATION_ROUTES.consolidate, body: { toLocationId } }),
        setRemaining,
      ),
    networkMode: 'always',
    onSuccess: () => {
      toast.success(say({ id: 'inventory.location-consolidated' }));
      if (isShown.current) onDone();
    },
    onError: (error) => {
      if (!isShown.current) toast.error(sayError(error));
    },
    onSettled: refresh,
  });
  const start = (): void => {
    if (!run.isPending) run.mutate();
  };
  return { start, remaining, isRunning: run.isPending, error: run.error };
}
