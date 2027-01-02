import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useNavigate } from '@tanstack/react-router';
import { DUPLICATE_SEARCH_KEY, EXCHANGE_SEARCH_KEY } from '../../order-create/constants';
import { toastWarnings } from '../../hooks/toast-warnings';
import type { OrderDetailDto } from '../dto';
import { type ConfirmCheck, useConfirmCheck } from '../../hooks/use-confirm-check';
import { dialogOfAction, type OrderDialog } from '../model/menu';
import { UNMARK_SPAM_ACTION } from '../constants';
import { confirmOrder, setOrderStatus, unmarkOrderSpam } from '../writes';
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
  /** Runs a menu action: opens its dialog, does it at once (restore, unschedule, not spam) or opens the create page. */
  readonly select: (action: string) => void;
  readonly busy: boolean;
}

/** The menu actions that write at once, without a dialog. */
function useDirectWrites(scope: StoreScope | null, orderId: string) {
  const toPending = useOrderWrite({
    write: () => setOrderStatus(scope, orderId, PENDING_STATUS),
    doneId: 'order-ops.detail-restored',
  });
  const unmarkSpam = useOrderWrite({
    write: () => unmarkOrderSpam(scope, orderId),
    doneId: 'order-ops.detail-not-spam-done',
  });
  return { toPending, unmarkSpam, pending: toPending.isPending || unmarkSpam.isPending };
}

/** What the header's buttons and menu do. Whether each is allowed is the server's answer, rendered, not decided here. */
export function useOrderCommands(
  scope: StoreScope | null,
  { id: orderId, orderNumber }: Pick<OrderDetailDto, 'id' | 'orderNumber'>,
  openDialog: (dialog: OrderDialog) => void,
): OrderCommands {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  const confirm = useOrderWrite({ write: () => confirmOrder(scope, orderId), doneId: 'order-ops.detail-confirmed' });
  const confirmCheck = useConfirmCheck({
    scope,
    orderId,
    orderNumber,
    confirm: (hasSeenWarnings) =>
      confirm.mutateAsync().then(
        (warnings) => {
          if (!hasSeenWarnings) toastWarnings(warnings, (id) => i18n._(id));
          return true;
        },
        () => false,
      ),
  });
  const direct = useDirectWrites(scope, orderId);
  const select = (action: string): void => {
    const dialog = dialogOfAction(action);
    if (dialog !== undefined) openDialog(dialog);
    else if (Object.hasOwn(CREATE_PAGE_SEARCH_KEYS, action)) {
      void navigate({ to: COD_ORDER_ROUTES.create, search: { [CREATE_PAGE_SEARCH_KEYS[action] ?? action]: orderId } });
    } else if (action === 'restore' || action === 'unschedule') direct.toPending.mutate();
    else if (action === UNMARK_SPAM_ACTION) direct.unmarkSpam.mutate();
  };
  return {
    confirmPending: confirm.isPending,
    confirmCheck,
    select,
    busy: confirm.isPending || direct.pending,
  };
}
