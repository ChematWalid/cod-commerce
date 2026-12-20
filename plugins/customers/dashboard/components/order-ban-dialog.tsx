import type { BuyerBlockDialogProps } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode } from 'react';
import { useBlocking } from '../hooks/use-blocking';
import { nameOf } from '../model/view';
import { useCustomer } from '../queries';
import { BlockDialog } from './block-dialog';

/**
 * The block dialog the order page opens (#525): the customer's name and counts are read as the customer page reads
 * them, so the server decides what the caller may cancel; nothing shows until they load.
 */
export function OrderBanDialog({ customerId, onClose }: BuyerBlockDialogProps): ReactNode {
  const customer = useCustomer(customerId, 1).data;
  const blocking = useBlocking(customerId);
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
