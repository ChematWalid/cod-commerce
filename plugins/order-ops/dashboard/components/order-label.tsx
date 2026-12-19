import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { OrderRowView } from '../model/order-row-view';

/** The order a dialog is about: its number (a code, read left to right) and the buyer's name. */
export function OrderLabel({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {row.number === null ? i18n._('order-ops.number-missing') : <LtrRun>{row.number}</LtrRun>} ·{' '}
      <bdi>{row.customerName}</bdi>
    </>
  );
}
