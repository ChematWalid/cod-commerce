import type { BuyerBlockDialogProps } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { type ReactNode, useEffect } from 'react';
import { useBlocking } from '../hooks/use-blocking';
import { errorMessageIdOf } from '../model/errors';
import { nameOf } from '../model/view';
import { useCustomer } from '../queries';
import { BlockDialog } from './block-dialog';

/**
 * The block dialog the order page opens (issue 525): the customer's name and counts are read as the customer page reads
 * them, so the server decides what the caller may cancel; nothing shows until they load. A failed read says so in a
 * toast and closes, so the order page's Ban button works again.
 */
export function OrderBanDialog({ customerId, onClose }: BuyerBlockDialogProps): ReactNode {
  const { i18n } = useLingui();
  const query = useCustomer(customerId, 1);
  const blocking = useBlocking(customerId);
  const { isError, error } = query;
  useEffect(() => {
    if (!isError) return;
    toast.error(i18n._(errorMessageIdOf(error)));
    onClose();
  }, [isError, error, i18n, onClose]);
  const customer = query.data;
  if (customer === undefined) return null;
  return (
    <BlockDialog
      name={nameOf(customer.name) ?? customer.phone}
      open
      ordersPlaced={customer.block?.ordersPlaced ?? 0}
      cancellable={customer.block?.cancellable ?? 0}
      pending={blocking.pending}
      result={blocking.result}
      onConfirm={blocking.block}
      onCancelRest={blocking.cancelRest}
      onClose={onClose}
    />
  );
}
