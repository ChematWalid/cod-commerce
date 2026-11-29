import { OutboxSweeper } from '@cod/plugin-platform-outbox';
import { EventBus } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import { CountingOrderPlacedPlugin } from '../fixtures/counting-order-placed.plugin';
import { aQuotedDraft, intakeSuite, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

// CI only (one local integration file per task, ADR 0018).
const suite = intakeSuite(976, 'test-order-intake-outbox', { extra: [CountingOrderPlacedPlugin] });
/** The announcement the outbox publishes after commit to enqueue the relay at once (ADR 0016). */
const IMMEDIATE_ENQUEUE_EVENT = 'OutboxEventsWrittenEvent';
/** The sweeper re-queues a pending event once it is a minute old. */
const SWEEP_AFTER_MS = 61_000;
const POLL_MS = 100;
const DEADLINE_MS = 20_000;

const seenRuns = async (quoteHash: string): Promise<number> =>
  (
    await sql<{ n: number }>(
      suite.app,
      'SELECT count(*)::int AS n FROM intake_order_placed_seen WHERE "quoteHash" = $1',
      [quoteHash],
    )
  )[0]?.n ?? 0;

async function untilSeen(quoteHash: string): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  while ((await seenRuns(quoteHash)) === 0) {
    if (Date.now() > deadline) throw new Error('the order.placed consumer never ran');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

describe('order.placed after a lost enqueue (ADR 0016, D3405)', () => {
  it('an intake committed without its enqueue still runs the order.placed consumer exactly once', async () => {
    // Arrange
    const store = suite.fixtures.a.stores[0];
    const variantId = await aVariant(suite.app, store, 'Sweeper kaftan', 2_500);
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, store, { variantId });
    const bus = suite.app.get(EventBus);
    const publish = bus.publish.bind(bus);
    const dropped = vi
      .spyOn(bus, 'publish')
      .mockImplementation((event) =>
        event.constructor.name === IMMEDIATE_ENQUEUE_EVENT ? Promise.resolve() : publish(event),
      );
    const placed = await submit(suite.app, store.id, draft);
    dropped.mockRestore();
    const quoteHash = quoteHashOf(draft.quoteToken);

    // Act
    const sweeper = suite.app.get(OutboxSweeper);
    await sweeper.sweep(new Date(Date.now() + SWEEP_AFTER_MS));
    await untilSeen(quoteHash);
    await sweeper.sweep(new Date(Date.now() + SWEEP_AFTER_MS));
    await new Promise((resolve) => setTimeout(resolve, POLL_MS * 10));

    // Assert
    expect(placed.status).toBe(201);
    expect(await seenRuns(quoteHash)).toBe(1);
  });
});
