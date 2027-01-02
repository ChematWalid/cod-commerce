import { OUTBOX_TOPICS, type TenantScope } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OutboxConsumerRegistry } from '../../application/consumer-registry';
import { DeliveryRunner } from '../../application/delivery-runner';
import type { DeliveryResult, OutboxEnvironment, OutboxPorts } from '../../application/ports';
import { OutboxParkError } from '../../domain/errors';

const LEAK = 'Key (email)=(a@b.c) already exists';
const scope = {} as TenantScope;

class HandlerError extends Error {}

beforeEach(() => {
  ends.length = 0;
});

const ends: [string, DeliveryResult][] = [];

function runnerWhoseHandlerThrows(error: Error | undefined, isStillOpen = true): DeliveryRunner {
  const ports = {
    scopes: {
      plain: <T>(_id: string, work: (s: TenantScope) => Promise<T>) => work(scope),
      transactional: <T>(_id: string, work: (s: TenantScope) => Promise<T>) => work(scope),
    },
    store: {
      findDelivery: () => Promise.resolve({ status: 'enqueued' }),
      recordAttempt: () => Promise.resolve(1),
      lockDelivery: () => Promise.resolve({ status: 'enqueued' }),
      findEvent: () => Promise.resolve({ storeId: null, topic: OUTBOX_TOPICS[0], aggregateId: null, payload: {} }),
      finishDelivery: () => Promise.resolve(isStillOpen),
    },
  } as unknown as OutboxPorts;
  const registry = {
    bindDispatch: () => undefined,
    get: () => ({ handle: () => (error === undefined ? Promise.resolve() : Promise.reject(error)) }),
  } as unknown as OutboxConsumerRegistry;
  const environment: OutboxEnvironment = {
    logger: { error: () => undefined, warn: () => undefined },
    clock: { now: () => 0 },
    meter: {
      delivered: (consumer, result) => ends.push([consumer, result]),
      seed: () => undefined,
      handled: () => undefined,
      written: () => undefined,
      requeued: () => undefined,
    },
  };
  return new DeliveryRunner(ports, registry, environment);
}

describe('DeliveryRunner retry', () => {
  it('rethrows a non-final failure to the queue without the handler message', async () => {
    const runner = runnerWhoseHandlerThrows(new HandlerError(LEAK));
    const data = { jobId: '1', outboxId: '1', createdAt: '2026-01-01T00:00:00.000Z', businessId: '1', consumer: 'c' };

    const thrown = await runner.run(data, { attempts: 1, retries: 3 }).catch((e: unknown) => e);

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).not.toContain('a@b.c');
    expect((thrown as Error).message).toBe('HandlerError (unexpected)');
  });
});

describe('DeliveryRunner counts (S7)', () => {
  const data = { jobId: '1', outboxId: '1', createdAt: '2026-01-01T00:00:00.000Z', businessId: '1', consumer: 'c' };

  it('counts a handled delivery as ok', async () => {
    await runnerWhoseHandlerThrows(undefined).run(data, { attempts: 1, retries: 3 });

    expect(ends).toEqual([['c', 'ok']]);
  });

  it('counts a retry, then failed on the last attempt', async () => {
    const runner = runnerWhoseHandlerThrows(new HandlerError('x'));

    await runner.run(data, { attempts: 1, retries: 3 }).catch(() => undefined);
    expect(ends).toEqual([['c', 'retry']]);
    await runner.run(data, { attempts: 4, retries: 3 });

    expect(ends).toEqual([
      ['c', 'retry'],
      ['c', 'failed'],
    ]);
  });

  it('counts no second end when the reconciler ended the delivery during its last attempt', async () => {
    await runnerWhoseHandlerThrows(new HandlerError('x'), false).run(data, { attempts: 4, retries: 3 });

    expect(ends).toEqual([]);
  });

  it('counts a parked delivery at once', async () => {
    await runnerWhoseHandlerThrows(new OutboxParkError('park')).run(data, { attempts: 1, retries: 3 });

    expect(ends).toEqual([['c', 'parked']]);
  });
});
