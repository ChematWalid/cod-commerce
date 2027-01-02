import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { EditPricingCaller } from '../../application/edit/edit-request';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { OfferOptionsService } from '../../application/upsell/offer-options.service';
import { OrderNotFoundError } from '../../domain/errors';
import type { QuantityBreaks } from '../../domain/upsell/candidates';
import { anEditableOrder, anItem, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: EditPricingCaller = { scope: A, storeIds: ['1'], discountStoreIds: [] };

describe('OfferOptionsService (P4.S3 Task 7, D4304)', () => {
  let ports: InMemoryEditPorts;
  let breaks: QuantityBreaks;
  let asked: string[];
  let service: OfferOptionsService;
  let recording: ReturnType<typeof recordingSignals>;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    breaks = { tiers: [2, 3], freeDeliveryAt: [] };
    asked = [];
    const edits = new OrderEditService({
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
      signals: (recording = recordingSignals()).signals,
    });
    const tiers = {
      breaksOf: (_scope: unknown, _storeId: string, productId: string) => {
        asked.push(productId);
        return Promise.resolve(breaks);
      },
    };
    service = new OfferOptionsService({ tiers, edits, signals: recording.signals });
  });

  it("prices each tier through the edit's preview, one engine call per option, and writes nothing", async () => {
    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options).toEqual({
      now: { kind: 'now', quantity: 1, total: 3_100, delta: 0, closest: false, freeDelivery: false },
      options: [
        { kind: 'tier', quantity: 2, total: 5_100, delta: 2_000, closest: true, freeDelivery: false },
        { kind: 'tier', quantity: 3, total: 7_350, delta: 4_250, closest: false, freeDelivery: false },
      ],
    });
    expect(asked).toEqual(['77']);
    expect(ports.requests.map((request) => request.next.lines)).toEqual([
      [{ variantId: '7', quantity: 2 }],
      [{ variantId: '7', quantity: 3 }],
    ]);
    expect(ports.writes).toEqual([]);
  });

  it('reads the order and its manual discounts once for all the options, then one engine call per option', async () => {
    // Arrange
    const reads: string[] = [];
    const [find, totalOf] = [ports.find.bind(ports), ports.totalOf.bind(ports)];
    ports.find = (scope, id) => {
      reads.push('order');
      return find(scope, id);
    };
    ports.totalOf = () => {
      reads.push('discounts');
      return totalOf();
    };

    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options.options).toHaveLength(2);
    expect(reads).toEqual(['order', 'discounts']);
    expect(ports.requests).toHaveLength(2);
  });

  it('measures deltas from the stored total, with the manual discounts taken off every option', async () => {
    // Arrange: 200 of manual discount; the stored total also drifted 50 under the engine's re-price.
    ports.manualDiscount = 200;
    ports.order = anEditableOrder({ total: 2_850 });

    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options.options.map(({ total, delta }) => [total, delta])).toEqual([
      [4_900, 2_050],
      [7_150, 4_300],
    ]);
  });

  it('shows a free-delivery threshold only when the engine waives the delivery there', async () => {
    // Arrange
    breaks = { tiers: [], freeDeliveryAt: [4] };
    const reprice = ports.reprice.bind(ports);
    ports.reprice = async (scope, storeId, request) => {
      const priced = await reprice(scope, storeId, request);
      if (!priced.available || (request.next.lines[0]?.quantity ?? 0) < 4) return priced;
      const after = {
        ...priced.after,
        delivery: { ...priced.after.delivery, price: 0 },
        total: priced.after.total - 600,
      };
      return { ...priced, after };
    };

    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options.options).toEqual([
      { kind: 'free_delivery', quantity: 4, total: 9_000, delta: 5_900, closest: true, freeDelivery: true },
    ]);
  });

  it('answers a two-product order as multi-line without asking the offers or the engine', async () => {
    // Arrange
    ports.order = anEditableOrder({ items: [anItem('7', 1, 2_500), anItem('8', 2, 1_000)] });

    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options).toMatchObject({ now: { quantity: 3 }, options: [], unavailable: 'multi-line' });
    expect([asked, ports.requests]).toEqual([[], []]);
  });

  it("hides another business's order, and says why a dispatched order or one under a live fulfilment has no options", async () => {
    // Arrange
    const foreign = service.optionsOf({ ...caller, scope: B }, '1001').catch((error: unknown) => error);
    ports.order = anEditableOrder({ status: 'Shipped' });

    // Act
    const shipped = await service.optionsOf(caller, '1001');
    ports.order = anEditableOrder();
    ports.locked = { ...ports.locked, hasLiveFulfilment: true };
    const fulfilled = await service.optionsOf(caller, '1001');

    // Assert
    expect(await foreign).toBeInstanceOf(OrderNotFoundError);
    for (const answer of [shipped, fulfilled]) {
      expect(answer).toMatchObject({ now: { quantity: 1, delta: 0 }, options: [], unavailable: 'not-editable' });
    }
    expect([asked, ports.requests]).toEqual([[], []]);
  });

  it('says a settled payment leaves no option, without asking the offers or the engine', async () => {
    // Arrange
    ports.locked = { ...ports.locked, paymentEditable: false };

    // Act
    const options = await service.optionsOf(caller, '1001');

    // Assert
    expect(options).toMatchObject({ options: [], unavailable: 'not-editable' });
    expect([asked, ports.requests]).toEqual([[], []]);
  });

  it("previews any cart with the order's own buyer, writing nothing", async () => {
    // Act
    const preview = await service.repricePreview(caller, '1001', { lines: [{ variantId: '7', quantity: 3 }] });

    // Assert
    expect(preview).toMatchObject({ after: { total: 7_350 }, delta: 4_250, fields: ['items', 'total'] });
    expect(ports.requests[0]?.next.phone).toBe(ports.order?.buyer.phoneE164);
    expect(ports.writes).toEqual([]);
  });

  it('counts a served list, and a multi-line order as unavailable', async () => {
    // Arrange
    await service.optionsOf(caller, '1001');
    ports.order = anEditableOrder({ items: [anItem('7', 1, 2_500), anItem('8', 2, 1_000)] });

    // Act
    await service.optionsOf(caller, '1001');

    // Assert
    expect(countsOf(recording.recorded, M.upsellOptions)).toEqual([
      [{ outcome: 'ok' }, 1],
      [{ outcome: 'unavailable' }, 1],
    ]);
  });
});
