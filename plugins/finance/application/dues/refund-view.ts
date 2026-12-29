import type { DueEntryView, RefundCeiling, RefundView } from '@cod/shared';
import type { ListedRefund } from '../../application/dues/due-list.service';
import type { DueEntry } from '../../domain/dues/due';

const entryView = ({
  occurredAt,
  id,
  kind,
  amount,
  walletId,
  method,
  correctsId,
  actorId,
  note,
}: DueEntry): DueEntryView => ({
  ...{ id, kind, amount, occurredAt: occurredAt.toISOString() },
  ...{ walletId, method, correctsId, actorId, note },
});

const ceilingView = ({ amount, actorId, occurredAt }: NonNullable<ListedRefund['ceiling']>): RefundCeiling => ({
  ...{ amount, actorId, setAt: occurredAt.toISOString() },
});

export const refundView = (refund: ListedRefund): RefundView => ({
  ...{ id: refund.id, storeId: refund.storeId, codOrderId: refund.codOrderId, orderNumber: refund.orderNumber },
  ...{ returnId: refund.returnId, dueAt: refund.dueAt.toISOString(), state: refund.state },
  ...{ proposed: refund.proposed, amount: refund.amount, paid: refund.paid, left: refund.left },
  ...{ toReview: refund.toReview, ceiling: refund.ceiling && ceilingView(refund.ceiling) },
  entries: refund.entries.map(entryView),
});
