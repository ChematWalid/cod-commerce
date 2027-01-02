import { describe, expect, it } from 'vitest';
import { OutboxSweeper } from '../../application/outbox-sweeper';
import type { OutboxDueScanPort, OutboxQueuesPort, PendingEventRow } from '../../application/ports';
import { OUTBOX_SWEEP_BATCH_SIZE, OUTBOX_SWEEP_BUDGET_MS } from '../../domain/constants';
import { FakePresence } from '../fixtures/fake-presence';

const NOW = new Date('2027-01-02T10:00:00Z');
const SLOW_ENQUEUE_MS = 1000;
const ROWS_IN_BUDGET = OUTBOX_SWEEP_BUDGET_MS / SLOW_ENQUEUE_MS;

describe('OutboxSweeper', () => {
  it('stops inside a batch once its time is spent, and leaves the rest for the next run', async () => {
    const rows: PendingEventRow[] = Array.from({ length: OUTBOX_SWEEP_BATCH_SIZE }, (_, index) => ({
      id: String(index + 1),
      createdAt: NOW,
      businessId: '1',
    }));
    const clock = { ms: NOW.getTime(), now: () => clock.ms };
    const queued: string[] = [];
    const scan = { pendingEvents: () => Promise.resolve(rows) } as unknown as OutboxDueScanPort;
    const queues: Pick<OutboxQueuesPort, 'enqueueRelay'> = {
      enqueueRelay: ({ outboxId }) => {
        clock.ms += SLOW_ENQUEUE_MS;
        queued.push(outboxId);
        return Promise.resolve();
      },
    };
    const logger = { error: () => undefined, warn: () => undefined };

    const result = await new OutboxSweeper(scan, queues, new FakePresence([]), { clock, logger }).sweep(NOW);

    expect(result).toEqual({ enqueued: ROWS_IN_BUDGET });
    expect(queued).toHaveLength(ROWS_IN_BUDGET);
  });
});
