import type { RefundCeiling, RefundView } from '@cod/shared';
import { dueEntryView } from './due-entry-view';
import type { ListedRefund } from './due-list.service';

const ceilingView = ({ amount, actorId, occurredAt }: NonNullable<ListedRefund['ceiling']>): RefundCeiling => ({
  ...{ amount, actorId, setAt: occurredAt.toISOString() },
});

export const refundView = (refund: ListedRefund): RefundView => ({
  ...{ id: refund.id, storeId: refund.storeId, codOrderId: refund.codOrderId, orderNumber: refund.orderNumber },
  ...{ returnId: refund.returnId, dueAt: refund.dueAt.toISOString(), state: refund.state },
  ...{ proposed: refund.proposed, amount: refund.amount, paid: refund.paid, left: refund.left },
  ...{ heldElsewhere: refund.heldElsewhere, countedElsewhere: refund.countedElsewhere },
  ...{ toReview: refund.toReview, ceiling: refund.ceiling && ceilingView(refund.ceiling) },
  entries: refund.entries.map(dueEntryView),
});
