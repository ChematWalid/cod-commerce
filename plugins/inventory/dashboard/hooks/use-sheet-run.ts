import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockSheetPreview } from '@cod/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { useRef, useState } from 'react';
import { confirmSheet } from '../api';
import { sheetErrorWordsOf } from '../model/errors';
import { confirmBodyOf, endWordsOf, runOf, runSheet, type SheetRun, stepOf } from '../model/sheet-run';
import { useRefreshInventory } from '../queries';
import { useIsShown } from './use-is-shown';
import { useWords } from './use-words';

export function useSheetRun(scope: StoreScope | null, preview: StockSheetPreview) {
  const refresh = useRefreshInventory();
  const isShown = useIsShown();
  const { say, language } = useWords();
  const [run, setRun] = useState(() => runOf(preview));
  const latest = useRef(run);
  const keep = (next: SheetRun): void => {
    latest.current = next;
    setRun(next);
  };
  const endText = (): string => endWordsOf(preview, latest.current).map(say).join(' · ');
  const saving = useMutation({
    mutationFn: () =>
      runSheet(latest.current, (part) => confirmSheet(scope, preview.importId, confirmBodyOf(preview, part)), keep),
    networkMode: 'always',
    onSuccess: () => {
      if (!isShown.current) toast.success(endText());
    },
    onError: (error) => {
      if (!isShown.current) toast.error(say(sheetErrorWordsOf(error, language)), { description: endText() });
    },
    onSettled: refresh,
  });
  return {
    run,
    step: stepOf(run, saving.isPending, saving.error),
    error: saving.error,
    go: () => {
      if (!saving.isPending) saving.mutate();
    },
  };
}
