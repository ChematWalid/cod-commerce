import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import type { OrderDetailDto } from '../dto';
import type { OrderDialog } from '../model/menu';
import { useOrderWrite } from '../hooks/use-order-write';
import { markOrderSpam, trustOrderDevice } from '../writes';
import { AcceptanceDialog } from './dialogs/acceptance-dialog';
import { CancelDialog } from './dialogs/cancel-dialog';
import { ConfirmActionDialog, type ConfirmActionTexts } from './dialogs/confirm-action-dialog';
import { ContactDialog } from './dialogs/contact-dialog';
import { DiscountDialog } from './dialogs/discount-dialog';
import { GoodsBackDialog } from './dialogs/goods-back-dialog';
import { ScheduleDialog } from './dialogs/schedule-dialog';
import { OrderStatusDialog } from './dialogs/status-dialog';

const SPAM_TEXTS: ConfirmActionTexts = {
  titleId: 'order-ops.detail-spam-title',
  bodyId: 'order-ops.detail-spam-body',
  confirmId: 'order-ops.detail-spam-confirm',
  destructive: true,
};
const TRUST_TEXTS: ConfirmActionTexts = {
  titleId: 'order-ops.detail-trust-title',
  bodyId: 'order-ops.detail-trust-body',
  confirmId: 'order-ops.detail-trust-confirm',
  destructive: false,
};

interface DialogProps {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}

interface OrderDialogsProps extends DialogProps {
  readonly dialog: OrderDialog;
  readonly onRecordKept: () => void;
}

function FlagDialog({ kind, scope, order, onClose }: DialogProps & { readonly kind: 'spam' | 'trust' }): ReactNode {
  const spam = kind === 'spam';
  const write = useOrderWrite({
    write: () => (spam ? markOrderSpam(scope, order.id) : trustOrderDevice(scope, order.id)),
    doneId: spam ? 'order-ops.detail-spam-done' : 'order-ops.detail-trust-done',
    onDone: onClose,
  });
  return (
    <ConfirmActionDialog
      texts={spam ? SPAM_TEXTS : TRUST_TEXTS}
      pending={write.isPending}
      onConfirm={() => {
        write.mutate();
      }}
      onClose={onClose}
    />
  );
}

/** The one dialog that is open. Each owns its form and closes itself when its write is done. */
export function OrderDialogs({ dialog, onRecordKept, ...props }: OrderDialogsProps): ReactNode {
  const { scope, order, onChanged, onClose } = props;
  switch (dialog) {
    case 'cancel':
      return (
        <CancelDialog {...{ scope, onChanged, onClose }} orderId={order.id} awaitsAnswer={order.awaitsParcelAnswer} />
      );
    case 'schedule':
      return <ScheduleDialog scope={scope} orderId={order.id} scheduledAt={order.scheduledAt} onClose={onClose} />;
    case 'status':
      return <OrderStatusDialog scope={scope} orderId={order.id} onClose={onClose} />;
    case 'discount':
      return <DiscountDialog scope={scope} orderId={order.id} total={order.totals.total} onClose={onClose} />;
    case 'contact':
      return (
        <ContactDialog
          scope={scope}
          orderId={order.id}
          buyer={order.buyer}
          total={order.totals.total}
          onClose={onClose}
        />
      );
    case 'goods-back':
      return <GoodsBackDialog {...props} onRecordKept={onRecordKept} />;
    case 'acceptance':
      return <AcceptanceDialog {...props} />;
    case 'spam':
    case 'trust':
      return <FlagDialog kind={dialog} {...props} />;
  }
}
