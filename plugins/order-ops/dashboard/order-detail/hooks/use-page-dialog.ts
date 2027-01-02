import { ASK_KEPT_SEARCH, COD_ORDER_ROUTES } from '@cod/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import type { OrderDialog } from '../model/menu';

export function usePageDialog(orderId: string) {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const isAsked = search['ask'] === ASK_KEPT_SEARCH.ask;
  const [dialog, setDialog] = useState<OrderDialog | null>(isAsked ? 'acceptance' : null);
  const closeDialog = (): void => {
    setDialog(null);
    if (isAsked) void navigate({ to: COD_ORDER_ROUTES.detail, params: { orderId }, search: {}, replace: true });
  };
  const recordKept = (): void => {
    setDialog('acceptance');
  };
  return { dialog, setDialog, recordKept, closeDialog };
}
