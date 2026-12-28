import type { TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { OutboxConsumerRegistry } from '../../application/consumer-registry';
import { OutboxRetry } from '../../application/outbox-retry.service';
import type { OutboxEnvironment, OutboxPorts } from '../../application/ports';
import { OutboxConsumerUnknownError } from '../../domain/errors';

const NOW = Date.parse('2026-12-28T10:00:00.000Z');
const SIX_DAYS_AGO = new Date('2026-12-22T10:00:00.000Z');
const failed = { outboxId: '11', consumer: 'inventory-returns' };

function retryOver({ isFailed = true, isKnown = true } = {}) {
  const asked: unknown[] = [];
  const ports = {
    scopes: {
      plain: <T>(businessId: string, work: (scope: TenantScope) => Promise<T>) => work({ businessId } as TenantScope),
    },
    store: {
      reopenFailed: (...args: unknown[]) => {
        asked.push(args);
        return Promise.resolve(isFailed);
      },
    },
  } as unknown as OutboxPorts;
  const get = (name: string) => {
    if (!isKnown) throw new OutboxConsumerUnknownError(name);
  };
  const environment = { clock: { now: () => NOW } } as unknown as OutboxEnvironment;
  return { asked, retry: new OutboxRetry(ports, { get } as unknown as OutboxConsumerRegistry, environment) };
}

describe('putting a failed delivery back', () => {
  it('reopens that one delivery of that business, if the event is still kept long enough', async () => {
    const { asked, retry } = retryOver();

    await retry.retry('7', failed);

    expect(asked).toEqual([[{ businessId: '7' }, failed, { since: SIX_DAYS_AGO, at: new Date(NOW) }]]);
  });

  it('refuses one that is not failed', async () => {
    const { retry } = retryOver({ isFailed: false });

    await expect(retry.retry('7', failed)).rejects.toMatchObject({ code: 'outbox.delivery-not-failed' });
  });

  it('refuses a consumer that no longer exists, whose delivery would stay open for ever', async () => {
    const { asked, retry } = retryOver({ isKnown: false });

    await expect(retry.retry('7', failed)).rejects.toMatchObject({ code: 'outbox.consumer-unknown' });
    expect(asked).toEqual([]);
  });
});
