import { type PermissionKey, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { OrderDetailService } from '../../application/detail/order-detail.service';
import type { ActionOrder, ParcelOutcome } from '../../domain/ports/order-actions.port';
import { plainDetailPorts } from '../fakes/detail-fakes';
import { anEditableOrder, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const caller: ActionCaller = { scope: { businessId: toBusinessId('1') }, storeIds: ['1'] };
const KEYS: ReadonlySet<PermissionKey> = new Set([
  'orders.view',
  'orders.acceptance.record',
  'orders.acceptance.correct',
]);
const PARTLY: ParcelOutcome = {
  acceptance: { acceptanceId: '77', kind: 'partly-accepted', cash: 2_500 },
  ...{ collected: 2_500, takesAcceptance: true },
};
const PAID_ON_RETURN: ParcelOutcome = {
  acceptance: { acceptanceId: '78', kind: 'paid-on-return', cash: 500 },
  ...{ collected: 500, takesAcceptance: true },
};

const detailOf = (over: Partial<ActionOrder>) => {
  const orders = new InMemoryOrders();
  orders.add(caller.scope, aPendingOrder('1003', { orderId: '91003', ...over }));
  const edit = new InMemoryEditPorts();
  edit.order = anEditableOrder({ id: '1003', orderId: '91003', total: 3_500 });
  return new OrderDetailService(plainDetailPorts(orders, edit)).detailOf(caller, '1003', () => KEYS);
};

describe('the order page of what a buyer kept or paid (P6.S6)', () => {
  it('shows the cash collected beside the total, the pills and the correction of a partly accepted order', async () => {
    const detail = await detailOf({ status: 'Delivered', outcome: PARTLY });

    expect(detail).toMatchObject({
      status: 'delivered',
      acceptance: PARTLY.acceptance,
      totals: { total: 3_500, collected: 2_500 },
      pills: { delivery: 'partially_delivered', payment: 'collected' },
      allowedActions: ['correct_acceptance'],
    });
  });

  it('says what the buyer of a returned order paid', async () => {
    const detail = await detailOf({ status: 'Returned', outcome: PAID_ON_RETURN });

    expect(detail).toMatchObject({
      acceptance: PAID_ON_RETURN.acceptance,
      totals: { total: 3_500, collected: 500 },
      pills: { delivery: 'returned', payment: 'collected' },
      allowedActions: ['correct_acceptance'],
    });
  });

  it('shows 0 for a parcel that came back without cash, which staff may still record', async () => {
    const outcome = { collected: 0, acceptance: null, takesAcceptance: true };

    const detail = await detailOf({ status: 'Returned', outcome });

    expect(detail).toMatchObject({ acceptance: null, totals: { collected: 0 }, allowedActions: ['record_acceptance'] });
  });

  it('adds nothing but a null acceptance to the page of any other order', async () => {
    const { acceptance, ...before } = await detailOf({ status: 'Confirmed' });

    expect(acceptance).toBeNull();
    expect(Object.keys(before)).toEqual([
      ...['id', 'storeId', 'orderNumber', 'createdAt', 'status', 'customStatus', 'isSpam', 'scheduledAt'],
      ...['confirmedAt', 'cancelReasonId', 'pills', 'items', 'totals', 'discounts', 'buyer', 'standing'],
      ...['capabilities', 'assigneeId', 'carrierAccountId', 'assignment', 'source', 'customFields', 'people'],
      ...['allowedActions', 'editable', 'editReach', 'awaitsParcelAnswer', 'paymentEditable'],
    ]);
    expect(before.pills).toEqual({ delivery: 'not_shipped', payment: 'pending' });
    expect(before.totals).toEqual({
      ...{ subtotal: 2_500, shipping: 1_000, shippingPriceSource: 'quote', discountTotal: 0 },
      ...{ total: 3_500, itemCount: 1 },
    });
    expect(before.items.map((line) => Object.keys(line))).toEqual([
      [
        ...['variantId', 'productId', 'name', 'sku', 'quantity', 'unitPrice', 'lineTotal', 'originalUnitPrice'],
        ...['kind', 'contents', 'components', 'isPack'],
      ],
    ]);
  });
});
