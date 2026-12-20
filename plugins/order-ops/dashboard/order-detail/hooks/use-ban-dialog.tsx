import { BuyerBlockDialogSlot } from '@cod/plugin-merchant-shell/shell-api';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../../constants';
import { ORDER_DETAIL_QUERY_KEY } from '../constants';
import type { OrderDetailDto } from '../dto';
import { banTargetOf } from '../model/buyer';
import type { OrderStoreState } from './use-order-store';

/**
 * The Ban button's flow (issue 525): `open` starts it and `slot` is the customers' block dialog while it runs, only once the
 * page sits on the order's store. Closing refetches the order, the list and its counts, as the block may have cancelled
 * orders and changed the buyer's standing.
 */
export function useBanDialog(
  order: OrderDetailDto,
  storeState: OrderStoreState,
): { readonly open: () => void; readonly slot: ReactNode } {
  const [banning, setBanning] = useState(false);
  const client = useQueryClient();
  const customerId = banTargetOf(order);
  const close = (): void => {
    setBanning(false);
    for (const queryKey of [ORDER_DETAIL_QUERY_KEY, ORDER_LIST_QUERY_KEY, ORDER_COUNTS_QUERY_KEY]) {
      void client.invalidateQueries({ queryKey });
    }
  };
  return {
    open: () => {
      setBanning(true);
    },
    slot: banning && storeState === 'ready' && customerId !== null && (
      <BuyerBlockDialogSlot customerId={customerId} onClose={close} />
    ),
  };
}
