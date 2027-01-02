import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { cancelMerged } from '../../application/merge/cancel-merged';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryCancelReasonStore, InMemoryOrderSettingsStore } from '../fakes/in-memory-settings';

const A = { businessId: toBusinessId('1') };

/** The system cancel of a merged-away order (D4803). */
describe('merged order cancel', () => {
  let orders: InMemoryOrders;
  let settings: InMemoryOrderSettingsStore;
  let reasons: InMemoryCancelReasonStore;

  beforeEach(() => {
    orders = new InMemoryOrders();
    settings = new InMemoryOrderSettingsStore();
    reasons = new InMemoryCancelReasonStore();
  });

  it('cancels as the system with no reason and the kept number as note, past a required reason', async () => {
    // Arrange
    await settings.save(A, { requireCancelReason: true });
    await reasons.insert(A, { name: 'Other', color: 'gray', askForNote: false, sortOrder: 1 });
    const order = aPendingOrder('1001');

    // Act
    await cancelMerged(orders, A, order, '#00000009');

    // Assert
    expect(orders.moves).toEqual([
      {
        id: '1001',
        to: 'Cancelled',
        details: { cancel: { reasonId: null, note: '#00000009', source: 'system', reasonGroup: 'merged' } },
      },
    ]);
    expect(orders.activities).toEqual([]);
  });

  it('refuses an order that is no longer pending, and moves nothing', async () => {
    // Act
    const answers = await Promise.allSettled([
      cancelMerged(orders, A, aPendingOrder('1002', { status: 'Cancelled' }), '#1'),
      cancelMerged(orders, A, aPendingOrder('1003', { status: 'Confirmed' }), '#1'),
    ]);

    // Assert
    expect(
      answers.map((answer) => (answer.status === 'rejected' ? (answer.reason as { code: string }).code : '')),
    ).toEqual([C.ORDER_MERGE_NOT_PENDING, C.ORDER_MERGE_NOT_PENDING]);
    expect(orders.moves).toEqual([]);
  });
});
