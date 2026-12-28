import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { type OrderEditCaller, OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { anEditableOrder, anEditInput, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const caller: OrderEditCaller = { scope: A, storeIds: ['1'], discountStoreIds: [] };

const codeOf = async (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'ok',
    (error: unknown) => (error as { code?: unknown }).code,
  );

describe('an edit of an order with packs', () => {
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

  describe('a pack of an order whose contents are not recorded', () => {
    const BLUE = [{ variantId: '32', quantity: 1 }];
    const inBlue = [{ variantId: '7', quantity: 1, contents: BLUE }];

    it('refuses a colour sent with a new note, and says why instead of dropping it', async () => {
      // Arrange
      const input = anEditInput(1, 3_100, { lines: inBlue });

      // Act
      const refused = await service
        .edit(caller, '1001', { ...input, client: { ...input.client, note: 'Call first' } })
        .catch((error: unknown) => error);

      // Assert
      expect(refused).toMatchObject({
        code: C.PACK_REFUSED,
        packProblems: [{ variantId: '7', reason: 'pack-changed' }],
      });
      expect(ports.requests[0]?.next.lines).toEqual(inBlue);
      expect(ports.writes).toEqual(['lock']);
    });

    it('does not call a colour alone nothing to edit', async () => {
      // Act
      const code = await codeOf(service.edit(caller, '1001', anEditInput(1, 3_100, { lines: inBlue })));

      // Assert
      expect(code).toBe(C.PACK_REFUSED);
    });

    it('renames its buyer without pricing it', async () => {
      // Arrange
      const input = anEditInput(1, 3_100);

      // Act
      await service.edit(caller, '1001', { ...input, client: { ...input.client, name: 'Amina C.' } });

      // Assert
      expect(ports.requests).toEqual([]);
      expect(ports.entries[0]?.payload?.['changedFields']).toEqual(['customerName']);
    });
  });

  describe('a pack of an order whose contents are recorded', () => {
    const RED = [{ variantId: '31', quantity: 1 }];
    const aPack = anItem('90', 1, 2_500, { contents: RED });

    it('refuses to take the pack out, since its products would keep their stock', async () => {
      // Arrange
      ports.order = anEditableOrder({ items: [aPack, anItem('7', 1, 2_500)], total: 5_600 });

      // Act
      const refused = await service.edit(caller, '1001', anEditInput(1, 3_100)).catch((error: unknown) => error);

      // Assert
      expect(refused).toMatchObject({
        code: C.PACK_REFUSED,
        packProblems: [{ variantId: '90', reason: 'pack-changed' }],
      });
      expect(ports.writes).toEqual(['lock']);
    });

    it('names a pack the edit keeps once', async () => {
      // Arrange
      ports.order = anEditableOrder({ items: [aPack] });
      const input = anEditInput(1, 5_600, { lines: [{ variantId: '90', quantity: 2, contents: RED }] });

      // Act
      const refused = await service.edit(caller, '1001', input).catch((error: unknown) => error);

      // Assert
      expect(refused).toMatchObject({ packProblems: [{ variantId: '90', reason: 'pack-changed' }] });
    });

    it('renames its buyer when the pack is sent back as it is', async () => {
      // Arrange
      ports.order = anEditableOrder({ items: [aPack] });
      const input = anEditInput(1, 3_100, { lines: [{ variantId: '90', quantity: 1, contents: RED }] });

      // Act
      await service.edit(caller, '1001', { ...input, client: { ...input.client, name: 'Amina C.' } });

      // Assert
      expect(ports.entries[0]?.payload?.['changedFields']).toEqual(['customerName']);
    });
  });

  it('refuses an order over the unit limit as too large, not as a pack that does not fit', async () => {
    // Arrange
    ports.packProblems = [{ variantId: '7', reason: 'too-many-units' }];

    // Act
    const code = await codeOf(service.edit(caller, '1001', anEditInput(2, 5_100)));

    // Assert
    expect(code).toBe(C.TOO_MANY_UNITS);
  });
});
