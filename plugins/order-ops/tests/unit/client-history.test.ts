import { type ClientHistoryOrder, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import {
  ClientHistoryService,
  type HistoryReach,
  type PhoneHistory,
  type PhoneHistorySource,
} from '../../application/client-history/client-history.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { assertHistoryReadable, clientHistoryOf } from '../../domain/client-history/history';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const PHONE = '+213555123456';

const aLatest = (id: string): ClientHistoryOrder => ({
  id,
  orderNumber: `#${id}`,
  status: 'Delivered',
  total: 3_100,
  createdAt: '2026-01-01T00:00:00.000Z',
});

/** The read model's answer per business, recording each reach it was asked with. */
class FakeHistory implements PhoneHistorySource {
  readonly byBusiness = new Map<string, PhoneHistory>();
  readonly reaches: HistoryReach[] = [];

  historyOf(scope: TenantScope, _codOrderId: string, reach: HistoryReach): Promise<PhoneHistory | null> {
    this.reaches.push(reach);
    return Promise.resolve(this.byBusiness.get(scope.businessId) ?? null);
  }
}

const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('the shape of a client history (D4305)', () => {
  it('counts every order, a partial delivery as delivered, and keeps the latest as given', () => {
    // Act
    const history = clientHistoryOf(
      [
        { status: 'Pending', count: 2 },
        { status: 'Delivered', count: 3 },
        { status: 'PartiallyDelivered', count: 1 },
        { status: 'Returned', count: 1 },
        { status: 'Cancelled', count: 4 },
      ],
      [aLatest('1')],
    );

    // Assert
    expect(history).toEqual({ orders: 11, delivered: 4, returned: 1, cancelled: 4, latest: [aLatest('1')] });
  });

  it("refuses a masked order and a phone that is not the order's, and reads the order's own phone", () => {
    // Act
    const answers = [
      [{ phoneE164: PHONE, isMasked: true }, undefined],
      [{ phoneE164: PHONE, isMasked: false }, '+213555000999'],
    ].map(([subject, phone]) => {
      try {
        assertHistoryReadable(subject as { phoneE164: string; isMasked: boolean }, phone as string | undefined);
        return 'ok';
      } catch (error: unknown) {
        return (error as { code: string }).code;
      }
    });

    // Assert
    expect(answers).toEqual([C.CLIENT_HISTORY_REFUSED, C.CLIENT_HISTORY_REFUSED]);
    expect(() => {
      assertHistoryReadable({ phoneE164: PHONE, isMasked: false }, PHONE);
    }).not.toThrow();
  });
});

describe('ClientHistoryService', () => {
  let orders: InMemoryOrders;
  let history: FakeHistory;
  let service: ClientHistoryService;
  const caller: ActionCaller = { scope: A, storeIds: ['1', '2'] };

  beforeEach(() => {
    orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001'));
    history = new FakeHistory();
    history.byBusiness.set(A.businessId, {
      phoneE164: PHONE,
      isMasked: false,
      byStatus: [{ status: 'Delivered', count: 2 }],
      latest: [aLatest('1001')],
    });
    service = new ClientHistoryService({ orders, history });
  });

  it("answers the order's buyer history, listing within every store the caller sees whole", async () => {
    // Act
    const answer = await service.historyOf(caller, '1001');

    // Assert
    expect(answer).toMatchObject({ orders: 2, delivered: 2, latest: [{ id: '1001' }] });
    expect(history.reaches).toEqual([{ allStoreIds: ['1', '2'] }]);
  });

  it('lists only assigned orders on the stores where the caller lacks orders.view-all', async () => {
    // Arrange
    orders.add(A, aPendingOrder('1002', { storeId: '2', assigneeId: '42' }));
    const assigned = { storeIds: ['2'], administratorId: '42' };

    // Act
    await service.historyOf({ ...caller, assigned }, '1002');

    // Assert
    expect(history.reaches).toEqual([{ allStoreIds: ['1'], assigned }]);
  });

  it("answers not found for another business's order, an unassigned one, and asks the read model nothing", async () => {
    // Arrange
    orders.add(A, aPendingOrder('1003', { storeId: '2', assigneeId: '7' }));

    // Act
    const foreign = await codeOf(service.historyOf({ ...caller, scope: B }, '1001'));
    const unassigned = await codeOf(
      service.historyOf({ ...caller, assigned: { storeIds: ['2'], administratorId: '42' } }, '1003'),
    );

    // Assert
    expect([foreign, unassigned]).toEqual([C.ORDER_NOT_FOUND, C.ORDER_NOT_FOUND]);
    expect(history.reaches).toEqual([]);
  });

  it("refuses a phone other than the order's own", async () => {
    // Act
    const code = await codeOf(service.historyOf(caller, '1001', '+213555000999'));

    // Assert
    expect(code).toBe(C.CLIENT_HISTORY_REFUSED);
  });
});
