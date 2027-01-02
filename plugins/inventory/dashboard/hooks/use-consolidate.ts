import { type StoreScope, useSaveEnds } from '@cod/plugin-merchant-shell/shell-api';
import { type ConsolidateStockView, LOCATION_ROUTES } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { writeFor } from '../api';
import { runConsolidate } from '../model/locations';
import { useRefreshInventory } from '../queries';
import { useWords } from './use-words';

export function useConsolidate(scope: StoreScope | null, toLocationId: string, onDone: () => void) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const refresh = useRefreshInventory();
  const { say, sayError } = useWords();
  const ends = useSaveEnds({
    savedText: say({ id: 'inventory.location-consolidated' }),
    errorTextOf: sayError,
    onSaved: onDone,
  });
  const run = useMutation({
    mutationFn: () =>
      runConsolidate(
        () => writeFor<ConsolidateStockView>(scope, { path: LOCATION_ROUTES.consolidate, body: { toLocationId } }),
        setRemaining,
      ),
    networkMode: 'always',
    onSuccess: () => {
      ends.onSuccess(undefined);
    },
    onError: ends.onError,
    onSettled: refresh,
  });
  const start = (): void => {
    if (!run.isPending) run.mutate();
  };
  return { start, remaining, isRunning: run.isPending, error: run.error };
}
