import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockSheetPreview } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmSheet } from '../api';
import { confirmBodyOf, runOf, runSheet } from '../model/sheet-run';
import { useRefreshInventory } from '../queries';

export function useSheetRun(scope: StoreScope | null, preview: StockSheetPreview) {
  const refresh = useRefreshInventory();
  const [run, setRun] = useState(() => runOf(preview));
  const saving = useMutation({
    mutationFn: () =>
      runSheet(run, (part) => confirmSheet(scope, preview.importId, confirmBodyOf(preview, part)), setRun),
    networkMode: 'always',
    onSettled: refresh,
  });
  return {
    run,
    isRunning: saving.isPending,
    hasStarted: !saving.isIdle,
    error: saving.error,
    go: () => {
      if (!saving.isPending) saving.mutate();
    },
  };
}
