import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useNavigate } from '@tanstack/react-router';
import { DUPLICATE_SEARCH_KEY, EXCHANGE_SEARCH_KEY } from '../../order-create/constants';
import { type ConfirmCheck, useConfirmCheck } from '../../hooks/use-confirm-check';
import { dialogOfAction, type OrderDialog } from '../model/menu';
import { confirmOrder, setOrderStatus } from '../writes';
import { useOrderWrite } from './use-order-write';

/** The status name that restores a cancelled order and takes a scheduled one back to pending (server rule). */
const PENDING_STATUS = 'pending';
/** The menu actions that open the create page, by the parameter that says how it starts. */
const CREATE_PAGE_SEARCH_KEYS: Readonly<Record<string, string>> = {
  duplicate: DUPLICATE_SEARCH_KEY,
  exchange: EXCHANGE_SEARCH_KEY,
};

interface OrderCommands {
  readonly confirmPending: boolean;
  readonly confirmCheck: ConfirmCheck;
  /** Runs a menu action: opens its dialog, does it at once (restore, unschedule) or opens the create page. */
  readonly select: (action: string) => void;
  readonly busy: boolean;
}

/** What the header's buttons and menu do. Whether each is allowed is the server's answer, rendered, not decided here. */
export function useOrderCommands(
  scope: StoreScope | null,
  orderId: string,
  openDialog: (dialog: OrderDialog) => void,
): OrderCommands {
  const navigate = useNavigate();
  const confirm = useOrderWrite({ write: () => confirmOrder(scope, orderId), doneId: 'order-ops.detail-confirmed' });
  const confirmCheck = useConfirmCheck({
    scope,
    orderId,
    confirm: () =>
      confirm.mutateAsync().then(
        () => true,
        () => false,
      ),
  });
  const toPending = useOrderWrite({
    write: () => setOrderStatus(scope, orderId, PENDING_STATUS),
    doneId: 'order-ops.detail-restored',
  });
  const select = (action: string): void => {
    const dialog = dialogOfAction(action);
    if (dialog !== undefined) openDialog(dialog);
    else if (Object.hasOwn(CREATE_PAGE_SEARCH_KEYS, action)) {
      void navigate({ to: COD_ORDER_ROUTES.create, search: { [CREATE_PAGE_SEARCH_KEYS[action] ?? action]: orderId } });
    } else if (action === 'restore' || action === 'unschedule') toPending.mutate();
  };
  return {
    confirmPending: confirm.isPending || confirmCheck.checking,
    confirmCheck,
    select,
    busy: confirm.isPending || toPending.isPending,
  };
}
