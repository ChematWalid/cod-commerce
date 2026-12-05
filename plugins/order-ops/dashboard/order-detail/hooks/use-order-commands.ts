import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useNavigate } from '@tanstack/react-router';
import { dialogOfAction, type OrderDialog } from '../model/menu';
import { confirmOrder, setOrderStatus } from '../writes';
import { useOrderWrite } from './use-order-write';

/** The status name that restores a cancelled order and takes a scheduled one back to pending (server rule). */
const PENDING_STATUS = 'pending';
/** The create page's query parameter that starts it from an existing order. */
const DUPLICATE_SEARCH_KEY = 'duplicate';

interface OrderCommands {
  readonly confirmPending: boolean;
  readonly confirm: () => void;
  /** Runs a menu action: opens its dialog, or does it at once (restore, unschedule, duplicate). */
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
  const toPending = useOrderWrite({
    write: () => setOrderStatus(scope, orderId, PENDING_STATUS),
    doneId: 'order-ops.detail-restored',
  });
  const select = (action: string): void => {
    const dialog = dialogOfAction(action);
    if (dialog !== undefined) openDialog(dialog);
    else if (action === 'duplicate') {
      void navigate({ to: COD_ORDER_ROUTES.create, search: { [DUPLICATE_SEARCH_KEY]: orderId } });
    } else if (action === 'restore' || action === 'unschedule') toPending.mutate();
  };
  return {
    confirmPending: confirm.isPending,
    confirm: () => {
      confirm.mutate();
    },
    select,
    busy: confirm.isPending || toPending.isPending,
  };
}
