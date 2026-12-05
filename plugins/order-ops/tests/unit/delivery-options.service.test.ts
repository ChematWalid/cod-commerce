import { type OrderShippingQuote, toBusinessId, type TenantScope, type Town, type WilayaCode } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import {
  type DeliveryQuotes,
  DeliveryOptionsService,
  type StopdeskDirectory,
} from '../../application/delivery/delivery-options.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditableOrder, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: ActionCaller = { scope: A, storeIds: ['1'] };
const DESK: Town = {
  id: '1601',
  provinceCode: '16',
  name: 'Alger Centre',
  arabicName: 'الجزائر الوسطى',
  names: [],
  codeOns: 1601,
  isStopdesk: true,
  isHomeDelivery: true,
};

type QuoteCall = Parameters<DeliveryQuotes['quote']>;

describe('DeliveryOptionsService (P4.S3 Task 6)', () => {
  let calls: QuoteCall[];
  let desks: { storeId: string; provinceCode: WilayaCode }[];
  let service: DeliveryOptionsService;
  let ports: InMemoryEditPorts;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    calls = [];
    desks = [];
    const quotes: DeliveryQuotes = {
      quote: (...call: QuoteCall): Promise<OrderShippingQuote> => {
        calls.push(call);
        return Promise.resolve({ price: 450, source: 'wilaya', resolved: true });
      },
    };
    const directory: StopdeskDirectory = {
      stopdesksOf: (storeId, provinceCode) => {
        desks.push({ storeId, provinceCode });
        return Promise.resolve([DESK]);
      },
    };
    service = new DeliveryOptionsService({ orders, projection: ports, quotes, desks: directory });
  });

  it("quotes the place for the order's own items on the order's store, with nothing to waive it", async () => {
    // Arrange
    ports.order = anEditableOrder({ items: [anItem('7', 2, 2_500), anItem('8', 1, 1_000, { productId: null })] });

    // Act
    const quote = await service.shippingQuote(caller, '1001', { provinceCode: '16', townOns: 1601, stopdesk: true });

    // Assert
    expect(quote).toEqual({ price: 450, source: 'wilaya', resolved: true });
    const [scope, storeId, request] = calls[0] ?? [];
    expect([(scope as TenantScope).businessId, storeId]).toEqual([A.businessId, '1']);
    expect(request).toEqual({
      provinceCode: '16',
      townOns: 1601,
      stopdesk: true,
      items: [{ productId: '77', quantity: 2 }],
    });
  });

  it("answers not found for another business's order and quotes nothing", async () => {
    // Act
    const code = await service
      .shippingQuote({ ...caller, scope: B }, '1001', { provinceCode: '16', stopdesk: false })
      .then(
        () => 'ok',
        (error: unknown) => (error as { code?: unknown }).code,
      );

    // Assert
    expect(code).toBe(C.ORDER_NOT_FOUND);
    expect(calls).toEqual([]);
  });

  it("answers the store's stop-desk communes of the wilaya", async () => {
    // Act
    const towns = await service.stopdesks('1', '16');

    // Assert
    expect(towns).toEqual([DESK]);
    expect(desks).toEqual([{ storeId: '1', provinceCode: '16' }]);
  });
});
