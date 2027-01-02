import { type OrderContactInput, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { contactEditOf } from '../../domain/edit/contact';
import { OrderTotalChangedError } from '../../domain/edit/errors';
import { anEditableOrder, anEditCaller, anItem, BUYER, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const caller = anEditCaller();
const NEW_PHONE = '+213555000999';
const contact: OrderContactInput = { name: BUYER.customerName, phone: NEW_PHONE, address: 'Rue 1' };

const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('contactEditOf (D4305)', () => {
  it("keeps the order's cart, add-ons, delivery, note and total, and takes the new name, phone and address", () => {
    // Arrange
    const order = anEditableOrder({
      buyer: { ...BUYER, buyerNote: 'Call first', deliveryType: 'stopdesk' },
      items: [anItem('7', 2, 2_250), anItem('9', 1, 0, { kind: 'addon', addonOfferId: '600', parentVariantId: '7' })],
    });

    // Act
    const input = contactEditOf(order, contact);

    // Assert
    expect(input).toEqual({
      lines: [{ variantId: '7', quantity: 2 }],
      client: {
        name: BUYER.customerName,
        phone: NEW_PHONE,
        wilayaCode: '16',
        communeOns: '1601',
        address: 'Rue 1',
        deliveryType: 'stopdesk',
        note: 'Call first',
      },
      expectedTotal: 3_100,
    });
  });

  it('keeps the stored address when the contact omits it, and clears it on an explicit null', () => {
    // Arrange
    const order = anEditableOrder({ buyer: { ...BUYER, address: 'Cité 5' } });
    const named = { name: 'Amina K.', phone: BUYER.phoneE164 };

    // Act
    const omitted = contactEditOf(order, named);
    const cleared = contactEditOf(order, { ...named, address: null });

    // Assert
    expect([omitted.client?.address, cleared.client?.address]).toEqual(['Cité 5', null]);
  });
});

describe('a contact edit through OrderEditService', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;
  const edit = (input: OrderContactInput = contact) =>
    service.edit(caller, '1001', (order) => contactEditOf(order, input));

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    service = new OrderEditService({
      orders,
      projection: ports,
      linked: ports,
      editor: ports,
      repricer: ports,
      discounts: ports,
      timeline: ports,
      publisher: ports,
      ids: ports,
      administrator: { idOf: () => Promise.resolve(42) },
      signals: recordingSignals().signals,
    });
  });

  it('re-prices a pending order with the new phone, re-links the guest and announces the contact by ids', async () => {
    // Act
    const preview = await edit();

    // Assert
    expect(preview).toMatchObject({ delta: 0, fields: ['phone', 'address'] });
    expect(ports.requests[0]?.next.phone).toBe(NEW_PHONE);
    expect(ports.relinked).toEqual([NEW_PHONE]);
    expect(ports.contactEdits).toEqual([{ orderId: '91001', codOrderId: '1001', storeId: '1' }]);
    expect(ports.writes.slice(-2)).toEqual(['outbox', 'contact']);
    expect(JSON.stringify(ports.entries[0]?.payload)).not.toMatch(/555000999|Rue 1/);
  });

  it('gives the new phone to the orders made for found parcels too, each told by its own row and event', async () => {
    ports.linkedOrders = [{ id: '2001', orderId: '201', storeId: '1' }];

    await edit();

    expect(ports.followed).toEqual([`2001 takes ${NEW_PHONE} of 1001`]);
    expect(ports.entries.map(({ codOrderId }) => codOrderId)).toEqual(['1001', '2001']);
    expect(ports.entries[1]?.payload).toEqual({ changedFields: ['phone'] });
    expect(ports.contactEdits.map(({ codOrderId }) => codOrderId)).toEqual(['1001', '2001']);
  });

  it('leaves those orders alone when only the name or the address changed', async () => {
    ports.linkedOrders = [{ id: '2001', orderId: '201', storeId: '1' }];

    await edit({ ...contact, name: 'Amina K.', phone: BUYER.phoneE164 });

    expect(ports.followed).toEqual([]);
    expect(ports.contactEdits.map(({ codOrderId }) => codOrderId)).toEqual(['1001']);
  });

  it('fixes the phone of a shipped order without re-pricing it or touching Vendure', async () => {
    // Arrange
    ports.order = anEditableOrder({ status: 'Shipped' });

    // Act
    const preview = await edit();

    // Assert
    expect(preview).toMatchObject({ delta: 0, after: { total: 3_100 } });
    expect(ports.requests).toEqual([]);
    expect(ports.writes.filter((write) => write !== 'lock')).toEqual([
      'save',
      'relink',
      'timeline',
      'outbox',
      'contact',
    ]);
    expect(ports.saved[0]?.fields.buyer).toMatchObject({ phoneE164: NEW_PHONE, address: 'Rue 1' });
  });

  it('refuses a contact edit once the order is delivered', async () => {
    // Arrange
    ports.order = anEditableOrder({ status: 'Delivered' });

    // Act
    const code = await codeOf(edit());

    // Assert
    expect(code).toBe(C.ORDER_NOT_EDITABLE);
    expect(ports.writes).toEqual(['lock']);
  });

  it('refuses a new phone that re-prices the order away from the expected total, writing nothing', async () => {
    // Arrange
    ports.shipping = 700;

    // Act
    const refused = await edit().catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(OrderTotalChangedError);
    expect(ports.writes).toEqual(['lock']);
  });

  it('announces no contact change for a note-only edit', async () => {
    // Arrange
    const noted = contactEditOf(anEditableOrder(), { name: BUYER.customerName, phone: BUYER.phoneE164 });

    // Act
    const client = noted.client ?? expect.fail('a contact edit names the buyer');
    await service.edit(caller, '1001', { ...noted, client: { ...client, note: 'Ring twice' } });

    // Assert
    expect(ports.contactEdits).toEqual([]);
  });
});
