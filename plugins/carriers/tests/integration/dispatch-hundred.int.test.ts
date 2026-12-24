import { RateLimiter } from '@cod/plugin-rate-limit';
import { describe, expect, it, vi } from 'vitest';
import { dispatchKit, dispatchSuite } from './dispatch-kit';

const ORDERS = 100;
/** The dispatch queue's own concurrency (`QUEUES.dispatch`). */
const WORKERS = 5;
const BUDGET_MS = 1_000;
/** Placing a hundred real orders takes most of it. */
const TIMEOUT_MS = 900_000;

const suite = dispatchSuite(981);
const kit = dispatchKit(suite);

describe('a hundred orders to a private courier (acceptance criterion)', { timeout: TIMEOUT_MS }, () => {
  it('are answered within a second and all go out with their order number', async () => {
    // Arrange
    await kit
      .api()
      .sql('UPDATE stock_level SET "stockOnHand" = $2 WHERE "productVariantId" = $1', [kit.variantId(), ORDERS]);
    // One buyer address may place 60 orders a minute; a fast machine passes that, and the rest would be held.
    const buckets = vi.spyOn(suite.app.get(RateLimiter), 'consume');
    buckets.mockResolvedValue({ allowed: true, retryAfterSeconds: 0, exhausted: false });
    const ids: string[] = [];
    for (let index = 0; index < ORDERS; index += 1) ids.push((await kit.confirmed()).codOrderId);
    buckets.mockRestore();
    const { administratorId } = await kit.api().member(suite.fixtures.a, ['orders.view']);
    await kit.api().asOwner(suite.fixtures.a);
    const { id: agentId } = await kit.api().connect({
      system: 'private-courier',
      autoValidate: false,
      writeOpeningNote: true,
      openingAllowed: true,
      fields: { member: String(administratorId) },
    });

    // Act
    const asked = performance.now();
    const { batchId, failures } = await kit.dispatch({ ids, agentId });
    const answered = performance.now() - asked;
    const parcelIds = kit.jobs.map(({ parcelId }) => parcelId);
    const started = performance.now();
    const waiting = [...parcelIds];
    await Promise.all(
      Array.from({ length: WORKERS }, async () => {
        for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) await kit.run(id);
      }),
    );
    const settled = performance.now() - started;
    const result = await kit.batch(batchId);

    // Assert
    // Written past vitest's silenced console: the time is part of the acceptance criterion.
    process.stdout.write(
      `dispatch of ${String(ORDERS)}: answered in ${answered.toFixed(0)} ms, sent in ${settled.toFixed(0)} ms\n`,
    );
    expect(failures).toEqual([]);
    expect(new Set(parcelIds).size).toBe(ORDERS);
    expect(result).toMatchObject({ pending: [], nonDispatchedOrders: [] });
    expect(result.dispatchedOrders).toHaveLength(ORDERS);
    expect(answered).toBeLessThan(BUDGET_MS);
    const wrong = await kit.api().sql(
      `SELECT o.id FROM cod_order o JOIN parcel p ON p."codOrderId" = o.id
       WHERE o.id = ANY($1) AND (p."trackingNumber" <> o."orderNumber" OR o."trackingNumber" <> o."orderNumber")`,
      [ids],
    );
    expect(wrong).toEqual([]);
  });
});
