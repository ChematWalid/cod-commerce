import { PLUGIN_TEST_INITIAL_DATA, createTwoBusinesses, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxStorePort } from '../../application/ports';
import { RemovedConsumers } from '../../application/removed-consumers';
import { OUTBOX_STORE } from '../../application/tokens';
import { OtelOutboxDeliveryMeter } from '../../infrastructure/outbox-delivery.meter';
import { createOutboxTestEnvironment, outboxKit } from './outbox-kit';

const SNOWFLAKE_WORKER_ID = 986;
const HOUR_MS = 3_600_000;
const KNOWN = 'counting';
const GONE = 'removed-in-a-deploy';

describe('the events of a consumer removed in a deploy', () => {
  const { server, adminClient } = createOutboxTestEnvironment(SNOWFLAKE_WORKER_ID);
  const kit = outboxKit(server);
  const T = new Date();
  const counted = vi.spyOn(OtelOutboxDeliveryMeter.prototype, 'delivered');
  let businesses: TwoBusinesses;
  let nextId = 7_500_000_000_000_000_000n;

  const hoursLater = (hours: number): Date => new Date(T.getTime() + hours * HOUR_MS);
  const end = (hours: number) => server.app.get(RemovedConsumers).end(hoursLater(hours));
  const statusOf = async (id: string) =>
    (await kit.sql(`SELECT "status", "lastError", "businessId" FROM "outbox_delivery" WHERE "outboxId" = $1`, [id]))[0];

  async function seed(consumer: string, business: 'a' | 'b' = 'a', status = 'enqueued'): Promise<string> {
    nextId += 1n;
    const id = nextId.toString();
    await kit.sql(
      `INSERT INTO "outbox_delivery"
         ("businessId", "createdAt", "outboxId", "consumer", "status", "attempts", "enqueuedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, 0, $2, $2)`,
      [businesses[business].businessId, T, id, consumer, status],
    );
    return id;
  }

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    businesses = await createTwoBusinesses(adminClient);
  }, 120_000);

  beforeEach(async () => {
    await kit.sql(`DELETE FROM "outbox_delivery"`);
    counted.mockClear();
  });

  afterAll(async () => {
    counted.mockRestore();
    await server.destroy();
  });

  it('end as failed after two days without a write, once, and are counted as unknown', async () => {
    // Arrange
    const [queued, pending] = [await seed(GONE), await seed(GONE, 'a', 'pending')];

    // Act
    const runs = [await end(47), await end(49), await end(50)];

    // Assert
    expect(runs).toEqual([{ ended: 0 }, { ended: 2 }, { ended: 0 }]);
    for (const id of [queued, pending]) {
      expect(await statusOf(id)).toMatchObject({ status: 'failed', lastError: 'consumer unknown' });
    }
    expect(counted.mock.calls).toEqual([
      ['unknown', 'failed'],
      ['unknown', 'failed'],
    ]);
  });

  it('stay while a server that knows the consumer still tries them', async () => {
    // Arrange
    const id = await seed(GONE);
    const scope = kit.scopeOf(await kit.newContext(), businesses.a.businessId);
    const key = { createdAt: T, outboxId: id, consumer: GONE };
    const store = server.app.get<OutboxStorePort>(OUTBOX_STORE);
    await store.recordAttempt(scope, key, hoursLater(20));

    // Act
    const swept = await end(49);
    const outcome = { status: 'failed', lastError: null, untouchedSince: hoursLater(1) } as const;
    const endedAfterTheScan = await store.finishDelivery(scope, key, outcome, hoursLater(49));

    // Assert
    expect(swept).toEqual({ ended: 0 });
    expect(endedAfterTheScan).toBe(false);
    expect(await statusOf(id)).toMatchObject({ status: 'enqueued' });
  });

  it('leave those of a consumer that exists, and those that are over, as they are', async () => {
    // Arrange
    const [known, parked] = [await seed(KNOWN), await seed(GONE, 'a', 'parked')];

    // Act
    const swept = await end(72);

    // Assert
    expect(swept).toEqual({ ended: 0 });
    expect([await statusOf(known), await statusOf(parked)]).toMatchObject([
      { status: 'enqueued' },
      { status: 'parked' },
    ]);
  });

  it('end each in its own business, and no other business can end them', async () => {
    // Arrange
    const [ofA, ofB] = [await seed(GONE), await seed(GONE, 'b')];
    const foreign = kit.scopeOf(await kit.newContext(), businesses.b.businessId);
    const key = { createdAt: T, outboxId: ofA, consumer: GONE };
    const outcome = { status: 'failed', lastError: null } as const;

    // Act
    const byB = await server.app.get<OutboxStorePort>(OUTBOX_STORE).finishDelivery(foreign, key, outcome, T);
    const swept = await end(49);

    // Assert
    expect(byB).toBe(false);
    expect(swept).toEqual({ ended: 2 });
    expect([await statusOf(ofA), await statusOf(ofB)]).toMatchObject([
      { status: 'failed', businessId: businesses.a.businessId },
      { status: 'failed', businessId: businesses.b.businessId },
    ]);
  });
});
