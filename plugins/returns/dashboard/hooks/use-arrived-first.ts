import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ArrivedFirstBody, RETURN_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { errorMessageIdOf } from '../model/errors';
import { routeOf, useReturnsWrite } from '../queries';

export function useArrivedFirst(scope: StoreScope | null, returnId: string) {
  const { i18n } = useLingui();
  const write = useReturnsWrite(scope);
  const choose = (body: ArrivedFirstBody): void => {
    if (write.isPending) return;
    void write.mutateAsync({ path: routeOf(RETURN_ROUTES.arrivedFirst, returnId), method: 'PUT', body }).then(
      () => toast.success(i18n._('returns.choice-saved')),
      (error: unknown) => toast.error(i18n._(errorMessageIdOf(error))),
    );
  };
  return { choose, pending: write.isPending };
}
