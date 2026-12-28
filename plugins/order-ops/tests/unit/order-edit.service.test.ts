import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { type OrderEditCaller, OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { EditVariantUnavailableError, OrderTotalChangedError } from '../../domain/edit/errors';
import { OrderNotFoundError, PackRefusedError } from '../../domain/errors';
import { anEditableOrder, anEditInput, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: OrderEditCaller = { scope: A, storeIds: ['1'], discountStoreIds: [] };
const discounter: OrderEditCaller = { ...caller, discountStoreIds: ['1'] };

/** The code a refused call throws with. */
const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('OrderEditService (D4301–D4303, D4309)', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    service = new OrderEditService({
      orders,
      projection: ports,
      editor: ports,
      repricer: ports,
      discounts: ports,
      timeline: ports,
      publisher: ports,
      administrator: { idOf: () => Promise.resolve(42) },
      signals: recordingSignals().signals,
    });
  });

  it('raises a line at the engine price and writes uses, Vendure, row, timeline and outbox in that order', async () => {
    // Act
    const preview = await service.edit(caller, '1001', anEditInput(2, 5_100));

    // Assert
    expect(preview).toMatchObject({ after: { goods: 4_500, shipping: 600, total: 5_100 }, delta: 2_000, drift: 0 });
    // Offer-use counters before Vendure's stock rows, the order intake takes them in (no deadlock).
    expect(ports.writes).toEqual(['lock', 'uses', 'vendure', 'save', 'timeline', 'outbox']);
    expect(ports.applied).toEqual([
      {
        lines: [
          {
            variantId: '7',
            giftOfferId: null,
            addonOfferId: null,
            quantity: 2,
            unitPrice: 2_250,
            parentVariantId: null,
          },
        ],
        quotedShipping: 600,
        quoteDiscounts: '[]',
        expectedTotal: 5_100,
      },
    ]);
    expect(ports.moved).toEqual([{ held: [], taken: [{ offerId: '501' }] }]);
    expect(ports.saved[0]?.fields).toMatchObject({ total: 5_100, offerIds: ['501'], hasDiscount: true });
    expect(ports.entries[0]).toMatchObject({
      codOrderId: '1001',
      kind: 'edit',
      actorKind: 'staff',
      actorId: 42,
      payload: { changedFields: ['items', 'total'], totalBefore: 3_100, totalAfter: 5_100, qtyChanges: ['7:1:2'] },
    });
    expect(ports.published).toEqual([
      { orderId: '91001', codOrderId: '1001', storeId: '1', totalBefore: 3_100, totalAfter: 5_100 },
    ]);
  });

  it('answers the preview of an edit without taking the order lock, and writes nothing', async () => {
    // Act
    const preview = await service.preview(caller, '1001', anEditInput(2, 0));

    // Assert
    expect(preview.fields).toEqual(['items', 'total']);
    expect(preview.lines).toEqual([{ variantId: '7', quantity: 2, unitPrice: 2_250, lineTotal: 4_500 }]);
    expect(ports.writes).toEqual([]);
  });

  it('refuses in the preview what the edit would refuse: nothing to edit, items past dispatch', async () => {
    // Act
    const nothing = await codeOf(service.preview(caller, '1001', anEditInput(1, 0)));
    ports.order = anEditableOrder({ status: 'Shipped' });
    const shipped = await codeOf(service.preview(caller, '1001', anEditInput(2, 0)));

    // Assert
    expect([nothing, shipped]).toEqual([C.NOTHING_TO_EDIT, C.ORDER_NOT_EDITABLE]);
  });

  it('keeps the stored prices of a pending order on a note or name edit: the engine is never asked', async () => {
    // Arrange
    const input = anEditInput(1, 3_100);
    const renamed = { ...input, client: { ...input.client, name: 'Amina K.', note: 'Call first' } };

    // Act
    const preview = await service.edit(caller, '1001', renamed);

    // Assert
    expect(preview).toMatchObject({ delta: 0, fields: ['customerName', 'note'], after: { total: 3_100 } });
    expect(ports.requests).toEqual([]);
    expect(ports.writes).toEqual(['lock', 'save', 'timeline', 'outbox', 'contact']);
    expect(ports.saved[0]).toMatchObject({ fields: { appliedOffers: [] }, items: null });
  });

  it('keeps the stored buyer when the edit sends no client, so a cart-only Switch never announces a contact edit', async () => {
    // Arrange: a stored buyer the dashboard could not send back as it is (a hidden phone, an address it trims).
    ports.order = anEditableOrder({ buyer: { ...anEditableOrder().buyer, address: '  Cité 5 ', buyerNote: 'Gate' } });
    const { lines, expectedTotal } = anEditInput(2, 5_100);

    // Act
    const preview = await service.edit(caller, '1001', { lines, expectedTotal });

    // Assert
    expect(preview.fields).toEqual(['items', 'total']);
    expect(ports.saved[0]?.fields.buyer).toEqual(ports.order.buyer);
    expect(ports.contactEdits).toEqual([]);
    expect(ports.relinked).toEqual([]);
  });

  it('refuses a stale expected total with the fresh preview and writes nothing', async () => {
    // Act
    const refused = await service.edit(caller, '1001', anEditInput(2, 5_000)).catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(OrderTotalChangedError);
    expect((refused as OrderTotalChangedError).preview.after.total).toBe(5_100);
    expect(ports.writes).toEqual(['lock']);
  });

  it('refuses an edit that changes nothing', async () => {
    // Act
    const code = await codeOf(service.edit(caller, '1001', anEditInput(1, 3_100)));

    // Assert
    expect(code).toBe(C.NOTHING_TO_EDIT);
    expect(ports.writes).toEqual(['lock']);
  });

  it('refuses items past dispatch or under a live fulfilment, and lets a note through without re-pricing', async () => {
    // Arrange
    const note = anEditInput(1, 3_100);
    const noted = { ...note, client: { ...note.client, note: 'Call before noon' } };

    // Act
    ports.order = anEditableOrder({ status: 'Shipped' });
    const shipped = await codeOf(service.edit(caller, '1001', anEditInput(2, 5_100)));
    ports.order = anEditableOrder({ status: 'Confirmed' });
    ports.locked = { ...ports.locked, hasLiveFulfilment: true };
    const fulfilled = await codeOf(service.edit(caller, '1001', anEditInput(2, 5_100)));
    ports.order = anEditableOrder({ status: 'Shipped' });
    const preview = await service.edit(caller, '1001', noted);

    // Assert
    expect([shipped, fulfilled]).toEqual([C.ORDER_NOT_EDITABLE, C.ORDER_NOT_EDITABLE]);
    expect(preview).toMatchObject({ delta: 0, fields: ['note'], after: { total: 3_100 } });
    expect(ports.requests).toEqual([]);
    expect(ports.writes.filter((write) => write !== 'lock')).toEqual(['save', 'timeline', 'outbox']);
    expect(ports.saved[0]).toMatchObject({
      fields: { buyer: { buyerNote: 'Call before noon' } },
      items: null,
    });
  });

  it('refuses an item edit when the COD payment is settled or not the only live one', async () => {
    // Arrange
    ports.locked = { ...ports.locked, paymentEditable: false };

    // Act
    const code = await codeOf(service.edit(caller, '1001', anEditInput(2, 5_100)));

    // Assert
    expect(code).toBe(C.EDIT_PAYMENT_LOCKED);
    expect(ports.writes).toEqual(['lock']);
  });

  it('keeps a manual discount of 500 out of delta and drift, and takes it off the expected total', async () => {
    // Arrange
    ports.manualDiscount = 500;
    ports.order = anEditableOrder({ total: 2_600, discountTotal: 500 });

    // Act
    const preview = await service.edit(caller, '1001', anEditInput(2, 4_600));

    // Assert
    expect(preview).toMatchObject({ delta: 2_000, drift: 0, after: { total: 4_600, discounts: 500 } });
    expect(ports.requests[0]?.storedTotal).toBe(3_100);
    expect(JSON.parse(ports.applied[0]?.quoteDiscounts ?? '[]')).toEqual([{ amount: 500, kind: 'manual' }]);
    expect(ports.entries[0]?.payload).toMatchObject({ manualDiscount: 500, totalAfter: 4_600 });
  });

  it('refuses a quantity cut that leaves the manual discounts above the goods', async () => {
    // Arrange
    ports.manualDiscount = 4_000;
    ports.order = anEditableOrder({ total: 1_100, discountTotal: 4_000, items: [anItem('7', 2, 2_250)] });

    // Act
    const code = await codeOf(service.edit(caller, '1001', anEditInput(1, 0)));

    // Assert
    expect(code).toBe(C.MANUAL_DISCOUNT_EXCEEDS_GOODS);
    expect(ports.writes).toEqual(['lock']);
  });

  it('keeps a typed shipping price over a re-quote of a new commune, needing no discount permission', async () => {
    // Arrange
    ports.order = anEditableOrder({ total: 2_500, shippingPriceSource: 'manual' });
    ports.locked = { ...ports.locked, quotedShipping: 0 };
    ports.shipping = 900;
    const input = anEditInput(2, 4_500);

    // Act
    const preview = await service.edit(caller, '1001', { ...input, client: { ...input.client, communeOns: '1602' } });

    // Assert
    expect(preview).toMatchObject({ after: { shipping: 0, total: 4_500 }, before: { shipping: 0, total: 2_500 } });
    expect(ports.applied[0]?.quotedShipping).toBe(0);
    expect(ports.saved[0]?.fields.shippingPriceSource).toBe('manual');
  });

  it('sets a typed shipping price only with orders.discount on the order store', async () => {
    // Arrange
    const input = anEditInput(1, 2_800, { shippingPrice: 300, shippingPriceSource: 'manual' });

    // Act
    const refused = await codeOf(service.edit(caller, '1001', input));
    const preview = await service.edit(discounter, '1001', input);

    // Assert
    expect(refused).toBe(C.DISCOUNT_PERMISSION_REQUIRED);
    expect(preview).toMatchObject({
      after: { shipping: 300, total: 2_800 },
      fields: ['shippingPriceSource', 'shipping', 'total'],
    });
  });

  it('re-links the order to the new phone after the row is saved, priced with the new phone', async () => {
    // Arrange
    const input = anEditInput(1, 3_100);

    // Act
    await service.edit(caller, '1001', { ...input, client: { ...input.client, phone: '+213555000999' } });

    // Assert
    expect(ports.requests[0]?.next.phone).toBe('+213555000999');
    expect(ports.relinked).toEqual(['+213555000999']);
    expect(ports.writes.indexOf('relink')).toBeGreaterThan(ports.writes.indexOf('save'));
    expect(ports.entries[0]?.payload?.['changedFields']).toEqual(['phone']);
    expect(JSON.stringify(ports.entries[0]?.payload)).not.toContain('555000999');
  });

  it('refuses a cart with a variant the store cannot sell, naming it', async () => {
    // Arrange
    ports.unavailable = ['8'];

    // Act
    const refused = await service
      .edit(caller, '1001', anEditInput(1, 0, { lines: [{ variantId: '8', quantity: 1 }] }))
      .catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(EditVariantUnavailableError);
    expect((refused as EditVariantUnavailableError).variantIds).toEqual(['8']);
  });

  it('refuses a pack that does not fit with its own error, writing nothing', async () => {
    // Arrange
    ports.packProblems = [{ variantId: '7', reason: 'choice-needed' }];

    // Act
    const refused = await service.edit(caller, '1001', anEditInput(2, 5_100)).catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(PackRefusedError);
    expect(refused).toMatchObject({ code: C.PACK_REFUSED, packProblems: ports.packProblems });
    expect(ports.writes).toEqual(['lock']);
  });

  it("answers not found for another business's order and locks nothing", async () => {
    // Act
    const refused = await service.edit({ ...caller, scope: B }, '1001', anEditInput(2, 5_100)).catch((e: unknown) => e);

    // Assert
    expect(refused).toBeInstanceOf(OrderNotFoundError);
    expect(ports.writes).toEqual([]);
  });
});
