import { type PermissionKey, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderDetailService } from '../../application/detail/order-detail.service';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import { plainDetailPorts } from '../fakes/detail-fakes';
import { anEditableOrder, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const caller: ActionCaller = { scope: { businessId: toBusinessId('1') }, storeIds: ['1'] };
const MAY_CANCEL: ReadonlySet<PermissionKey> = new Set(['orders.view', 'orders.cancel']);
const LINK = {
  ...{ ofOrderId: '1001', siblingOrderId: null },
  money: { credit: 3_000, state: 'due', collect: 0, owed: 500 },
} as const;

/** The page of one order, whose return is stuck when `conflictWith` names the other order. */
const detailOf = (over: Partial<ActionOrder>, conflictWith: string | null = null) => {
  const orders = new InMemoryOrders();
  orders.add(caller.scope, aPendingOrder('1003', { orderId: '91003', ...over }));
  const edit = new InMemoryEditPorts();
  edit.order = anEditableOrder({ id: '1003', orderId: '91003' });
  const conflicts = { conflictOf: () => Promise.resolve(conflictWith) };
  return new OrderDetailService({ ...plainDetailPorts(orders, edit), conflicts }).detailOf(
    caller,
    '1003',
    () => MAY_CANCEL,
  );
};

describe('the order page of an exchange (P5.S3)', () => {
  it('shows its credit, its settlement and the order whose return is stuck', async () => {
    // Act
    const detail = await detailOf({ status: 'Delivered', exchange: LINK }, '1001');

    // Assert
    expect(detail.exchange).toEqual({ ...LINK, conflictWith: '1001' });
  });

  it('offers no Restore once it is cancelled (D5317)', async () => {
    // Act
    const exchange = await detailOf({ status: 'Cancelled', exchange: LINK });
    const ordinary = await detailOf({ status: 'Cancelled' });

    // Assert
    expect(exchange.exchange).toEqual({ ...LINK, conflictWith: null });
    expect(exchange.allowedActions).not.toContain('restore');
    expect(ordinary.allowedActions).toContain('restore');
  });

  it('says nothing of exchanges for an order that has none', async () => {
    expect(await detailOf({})).not.toHaveProperty('exchange');
  });
});
