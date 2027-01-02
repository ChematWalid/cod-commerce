import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  anEditableOrder,
  anEditCaller,
  anEditInput,
  anItem,
  aRecordedPack,
  InMemoryEditPorts,
} from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const caller = anEditCaller();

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

  describe('a pack of an order whose contents are not recorded', () => {
    const BLUE = [{ variantId: '32', quantity: 1 }];
    const inBlue = [{ variantId: '7', quantity: 1, contents: BLUE }];

    it('takes the colour sent with a new note, and records it', async () => {
      // Arrange
      const input = anEditInput(1, 3_100, { lines: inBlue });

      // Act
      await service.edit(caller, '1001', { ...input, client: { ...input.client, note: 'Call first' } });

      // Assert
      expect(ports.requests[0]?.next.lines).toEqual(inBlue);
      expect(ports.saved[0]?.items).toMatchObject([{ id: 'item-1', contents: BLUE }]);
      expect(ports.entries[0]?.payload).toMatchObject({
        changedFields: ['items', 'note'],
        contentsChanged: ['7'],
        qtyChanges: [],
      });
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
    const [RED, BLUE] = [[{ variantId: '31', quantity: 1 }], [{ variantId: '32', quantity: 1 }]];
    const aPack = anItem('90', 1, 1_000, { contents: RED });
    const recorded = [aRecordedPack(RED)];
    const inPack = (contents: typeof RED, quantity = 1) => ({ variantId: '90', quantity, contents });

    beforeEach(() => {
      ports.order = anEditableOrder({ items: [aPack], recordedContents: recorded, total: 1_600 });
    });

    it('prices it with the contents the order holds, which the pack of today need not allow (D6716)', async () => {
      // Act
      await service.edit(caller, '1001', anEditInput(1, 2_600, { lines: [inPack(RED, 2)] }));

      // Assert
      expect(ports.requests[0]?.acceptedContents).toEqual(recorded);
    });

    it('accepts what trusted code adds to them, and nothing a request says', async () => {
      // Arrange
      const added = [aRecordedPack(BLUE)];
      const forged = { ...anEditInput(1, 2_600, { lines: [inPack(RED, 2)] }), acceptedContents: added };

      // Act
      await service.preview(caller, '1001', forged);
      await service.preview(caller, '1001', forged, { merged: { items: [], recordedContents: added } });

      // Assert
      expect(ports.requests.map(({ acceptedContents }) => acceptedContents)).toEqual([
        recorded,
        [...added, ...recorded],
      ]);
    });

    it('records the packs another order had at their own list prices, its own winning for equal contents (D6706)', async () => {
      // Arrange
      const others = [aRecordedPack(RED, 900), aRecordedPack(BLUE, 1_500)];
      const input = anEditInput(1, 2_600, { lines: [inPack(RED), inPack(BLUE)] });

      // Act
      await service.edit(caller, '1001', input, { merged: { items: [], recordedContents: others } });

      // Assert
      expect(ports.applied[0]?.packs?.recorded).toEqual([...others, ...recorded]);
    });

    it('hands the lines to Vendure and to the read model under the same ids, with what was recorded', async () => {
      // Act
      await service.edit(caller, '1001', anEditInput(1, 3_600, { lines: [inPack(RED, 2), inPack(BLUE)] }));

      // Assert
      const [items, applied] = [ports.saved[0]?.items, ports.applied[0]];
      expect(items?.map(({ id, quantity, contents }) => [id, quantity, contents])).toEqual([
        ['item-1', 2, RED],
        ['item-2', 1, BLUE],
      ]);
      expect(applied?.packs).toEqual({ lines: items, recorded });
      expect(applied?.lines).toEqual(items);
    });

    it('names a pack whose colour alone changed, at the same total', async () => {
      // Act
      await service.edit(caller, '1001', anEditInput(1, 1_600, { lines: [inPack(BLUE)] }));

      // Assert
      expect(ports.entries[0]?.payload).toMatchObject({
        changedFields: ['items'],
        contentsChanged: ['90'],
        qtyChanges: [],
        totalBefore: 1_600,
        totalAfter: 1_600,
      });
    });

    it('takes the pack out', async () => {
      // Act
      await service.edit(caller, '1001', anEditInput(1, 3_100));

      // Assert
      expect(ports.applied[0]?.packs?.lines.map(({ contents }) => contents)).toEqual([null]);
    });

    it('previews each colour with its own total', async () => {
      // Act
      const preview = await service.preview(
        caller,
        '1001',
        anEditInput(1, 0, { lines: [inPack(RED, 2), inPack(BLUE)] }),
      );

      // Assert
      expect(preview.lines).toEqual([
        { variantId: '90', quantity: 2, unitPrice: 1_000, lineTotal: 2_000, contents: RED },
        { variantId: '90', quantity: 1, unitPrice: 1_000, lineTotal: 1_000, contents: BLUE },
      ]);
    });

    it('renames its buyer when the pack is sent back as it is', async () => {
      // Arrange
      const input = anEditInput(1, 3_100, { lines: [{ variantId: '90', quantity: 1, contents: RED }] });

      // Act
      await service.edit(caller, '1001', {
        ...input,
        expectedTotal: 1_600,
        client: { ...input.client, name: 'Amina C.' },
      });

      // Assert
      expect(ports.entries[0]?.payload?.['changedFields']).toEqual(['customerName']);
    });
  });

  it('refuses an order over the unit limit as too large, not as a pack that does not fit', async () => {
    // Arrange
    ports.lineProblems = [{ variantId: '7', reason: 'too-many-units' }];

    // Act
    const code = await codeOf(service.edit(caller, '1001', anEditInput(2, 5_100)));

    // Assert
    expect(code).toBe(C.TOO_MANY_UNITS);
  });
});
