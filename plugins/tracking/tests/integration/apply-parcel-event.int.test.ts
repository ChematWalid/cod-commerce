import { OutboxService } from '@cod/plugin-platform-outbox';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { ApplyParcelEventService, type ParcelEventInput, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(979, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

describe('applying a parcel event (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  /** A parcel the carrier took, its order Shipped. */
  const dispatched = async () => {
    const made = await aParcel('finds', answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    return made;
  };

  const apply = async (parcelId: string, event: Partial<ParcelEventInput>, business?: BusinessFixture) =>
    suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(business ?? suite.fixtures.a), {
      parcelId,
      eventKey: `key-${event.status ?? 'raw'}`,
      occurredAt: new Date(),
      status: 'in-transit',
      rawStatus: 'En route',
      source: 'carrier',
      ...event,
    });

  const countOf = async (table: 'parcel_event' | 'outbox_event', where: string, id: string) =>
    (await kit.api().sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${where} = $1`, [id]))[0]?.n;

  it('applies an event once, however often it is heard, and ignores an older stage', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();

    // Act
    const first = await apply(parcelId, {});
    const again = await apply(parcelId, {});
    const older = await apply(parcelId, { status: 'in-desk', occurredAt: new Date('2020-01-01Z') });

    // Assert
    expect([first, again, older]).toEqual(['applied', 'duplicate', 'stale']);
    expect(await countOf('parcel_event', '"parcelId"', parcelId)).toBe(1);
    expect(await kit.orderRowOf(order)).toMatchObject({ trackingStatus: 'in-transit', rawTrackingStatus: 'En route' });
  });

  it('delivers on a late "delivered": the order, its payment, and nothing after it', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();
    await apply(parcelId, {});

    // Act
    const delivered = await apply(parcelId, { status: 'delivered', occurredAt: new Date('2020-01-01Z') });
    const after = await apply(parcelId, { status: 'returning' });

    // Assert
    expect([delivered, after]).toEqual(['applied', 'after-terminal']);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
    const payments = await kit.api().sql('SELECT state FROM payment WHERE "orderId" = $1', [order.orderId]);
    expect(payments).toEqual([{ state: 'Settled' }]);
  });

  it('keeps a courier note and an unmapped word without moving the parcel', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();

    // Act
    const raw = await apply(parcelId, { status: null, rawStatus: 'Ramassage', eventKey: 'raw' });
    const noted = await apply(parcelId, { status: null, rawStatus: null, eventKey: 'note', note: 'Call first' });

    // Assert
    expect([raw, noted]).toEqual(['raw-only', 'note-only']);
    expect(await kit.orderRowOf(order)).toMatchObject({
      trackingStatus: 'to-desk',
      rawTrackingStatus: 'Ramassage',
      hasCourierNotes: true,
    });
  });

  it('commits nothing when a part fails, so the same event applies on a retry', async () => {
    // Arrange
    const { parcelId } = await dispatched();
    vi.spyOn(suite.app.get(OutboxService), 'add').mockRejectedValueOnce(new Error('outbox down'));

    // Act
    const failed = apply(parcelId, {});
    await expect(failed).rejects.toThrow('outbox down');
    const retried = await apply(parcelId, {});

    // Assert
    expect(retried).toBe('applied');
    expect(await countOf('parcel_event', '"parcelId"', parcelId)).toBe(1);
  });

  it('applies a validation asked before the carrier repeated the same stage', async () => {
    // Arrange
    const { parcelId } = await dispatched();
    const askedAt = new Date();
    await apply(parcelId, { status: 'in-desk', eventKey: 'first' });
    await apply(parcelId, { status: 'in-desk', eventKey: 'repeated' });

    // Act
    const outcome = await apply(parcelId, {
      status: 'in-transit',
      onlyFrom: 'in-desk',
      occurredAt: askedAt,
      eventKey: 'validated',
    });

    // Assert
    expect(outcome).toBe('applied');
  });

  it.each([
    ['delivered', 'Confirmed', 'Authorized'],
    ['returned', 'Returned', 'Cancelled'],
  ] as const)(
    'commits "%s" once on an order left Confirmed by a hand delivery: %s, its payment %s, no stock touched',
    async (status, orderStatus, payment) => {
      // Arrange
      const { order, parcelId } = await dispatched();
      // As the race leaves it: the fulfilment delivered by hand, the order never Shipped.
      await kit.api().sql(`UPDATE "order" SET state = 'Confirmed' WHERE id = $1`, [order.orderId]);
      await kit.api().sql(`UPDATE cod_order SET status = 'Confirmed' WHERE id = $1`, [order.codOrderId]);
      await kit
        .api()
        .sql(
          `UPDATE fulfillment SET state = 'Delivered' WHERE id = (SELECT "fulfilmentId"::int FROM parcel WHERE id = $1)`,
          [parcelId],
        );
      const before = { stock: await kit.stockIn(), moves: await kit.movementsOf(order) };

      // Act
      const first = await apply(parcelId, { status });
      const again = await apply(parcelId, { status });

      // Assert
      expect([first, again]).toEqual(['applied', 'duplicate']);
      expect(await kit.orderRowOf(order)).toMatchObject({ status: orderStatus, trackingStatus: status });
      expect({ stock: await kit.stockIn(), moves: await kit.movementsOf(order) }).toEqual(before);
      const payments = await kit.api().sql('SELECT state FROM payment WHERE "orderId" = $1', [order.orderId]);
      expect(payments).toEqual([{ state: payment }]);
    },
  );

  it("finds none of business A's parcels from business B", async () => {
    // Arrange
    const { order, parcelId } = await dispatched();

    // Act
    const outcome = await apply(parcelId, {}, suite.fixtures.b);

    // Assert
    expect(outcome).toBe('not-found');
    expect(await kit.orderRowOf(order)).toMatchObject({ trackingStatus: 'to-desk' });
  });
});
