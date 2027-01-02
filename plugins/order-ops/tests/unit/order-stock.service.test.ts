import { describe, expect, it } from 'vitest';
import { OrderStockService } from '../../application/order-stock.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import type { ActionOrder } from '../../domain/ports/order-actions.port';

const STORE = '4200000000000000001';
const order = { id: '51', storeId: STORE, assigneeId: '12' } as ActionOrder;
const service = new OrderStockService({
  orders: { find: (_scope, storeIds, id) => Promise.resolve(id === '51' && storeIds.includes(STORE) ? order : null) },
  stock: { of: () => Promise.resolve([{ variantId: '7', isShort: true, available: 3 }]) },
});
const callerOn = (assignedTo?: string) => ({
  scope: { businessId: '1' as never },
  storeIds: [STORE],
  ...(assignedTo === undefined ? {} : { assigned: { storeIds: [STORE], administratorId: assignedTo } }),
});

describe('the stock of an order', () => {
  it('says how many are available only on a store where the member may see stock', async () => {
    const withNumbers = await service.stockOf(callerOn(), '51', (storeId) => storeId === STORE);
    const without = await service.stockOf(callerOn(), '51', () => false);

    expect(withNumbers).toEqual({ lines: [{ variantId: '7', isShort: true, available: 3 }] });
    expect(without).toEqual({ lines: [{ variantId: '7', isShort: true }] });
    expect(JSON.stringify(without)).not.toContain('available');
  });

  it("answers a member who only sees their own orders not found for another member's", async () => {
    await expect(service.stockOf(callerOn('99'), '51', () => true)).rejects.toMatchObject({ code: C.ORDER_NOT_FOUND });
    await expect(service.stockOf(callerOn('12'), '51', () => true)).resolves.toMatchObject({ lines: [{}] });
  });
});
