import { readRequestToken, sendForStore, type StoreScope, useSaveEnds } from '@cod/plugin-merchant-shell/shell-api';
import { FINANCE_ROUTES, type FixedCostsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { profitRequest } from '../api';
import { REPORT_ELEMENT_ID } from '../constants';
import { errorIdOf } from '../model/errors';
import { useRefreshProfit } from '../queries';

const NONE: FixedCostsView = { none: true };

const keepFocusOnPage = (): void => {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(REPORT_ELEMENT_ID)?.focus();
  });
};

export function useNoFixedCosts(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const refresh = useRefreshProfit();
  const errorTextOf = (error: unknown): string => i18n._(errorIdOf(error));
  const ends = useSaveEnds<FixedCostsView>({
    ...{ savedText: i18n._('profit.noted-none'), errorTextOf, onSaved: () => undefined },
    onRefused: (error) => toast.error(errorTextOf(error)),
  });
  const saving = useMutation({
    networkMode: 'always',
    mutationFn: () =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        profitRequest<FixedCostsView>(FINANCE_ROUTES.fixedCosts, { method: 'PUT', body: NONE }),
      ),
    ...ends,
    onSettled: () => void refresh().then(keepFocusOnPage),
  });
  const tell = (): void => {
    if (!saving.isPending) saving.mutate();
  };
  return { tell, isSaving: saving.isPending };
}
