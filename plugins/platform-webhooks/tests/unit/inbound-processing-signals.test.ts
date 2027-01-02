import type { TenantScope } from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InboundWebhookHandlerRegistry } from '../../application/handler-registry';
import { InboundProcessor } from '../../application/inbound-processor';
import { type DueInboundJob, InboundReconcileSource } from '../../application/inbound-reconcile-source';
import type { InboundEnvironment, InboundPorts } from '../../application/ports';
import type { InboundStatus, InboundWebhookHandler } from '../../domain/inbound-webhook-handler';

const RECEIVED_AT = new Date('2026-12-24T10:00:00.000Z');
const WAITED_MS = 1500;
const NOW = RECEIVED_AT.getTime() + WAITED_MS;
const DATA = { jobId: 'iw-1', inboundId: '1', receivedAt: RECEIVED_AT.toISOString(), businessId: '9' };
const FIRST_TRY = { attempts: 1, retries: 9 };
const LAST_TRY = { attempts: 10, retries: 9 };

const ended = vi.fn();
const handle = vi.fn<InboundWebhookHandler['process']>();
const finish = vi.fn(() => Promise.resolve(true));

function build(status: InboundStatus = 'received') {
  const row = { id: '1', receivedAt: RECEIVED_AT, provider: 'demo', status, payload: Buffer.from('{}') };
  const inScope = (_business: unknown, work: (scope: TenantScope) => Promise<unknown>) => work({} as TenantScope);
  const ports = {
    store: {
      find: () => Promise.resolve(row),
      lock: () => Promise.resolve(row),
      recordAttempt: () => Promise.resolve(1),
      finish,
    },
    scopes: { transactional: inScope, plain: inScope },
  } as unknown as InboundPorts;
  const environment = {
    logger: { error: () => undefined, warn: () => undefined },
    clock: { now: () => NOW },
    meter: { processing: (_provider: string, work: () => Promise<unknown>) => work(), ended },
  } as unknown as InboundEnvironment;
  const registry = new InboundWebhookHandlerRegistry();
  registry.register({ provider: 'demo', process: handle } as unknown as InboundWebhookHandler);
  return {
    processor: new InboundProcessor(ports, registry, environment),
    source: new InboundReconcileSource({} as never, ports, environment),
  };
}

beforeEach(() => {
  ended.mockReset();
  handle.mockReset();
  finish.mockReset().mockResolvedValue(true);
});

describe('what a run of a stored webhook counts as (issue 557)', () => {
  it.each(['processed', 'ignored'] as const)('counts %s with the time since receipt', async (result) => {
    // Arrange
    handle.mockResolvedValue(result);

    // Act
    await build().processor.run(DATA, FIRST_TRY);

    // Assert
    expect(ended.mock.calls).toEqual([['demo', result, WAITED_MS]]);
  });

  it('counts a throw before the last attempt as retry and throws it to the queue', async () => {
    // Arrange
    handle.mockRejectedValue(new Error('boom'));

    // Act
    const run = build().processor.run(DATA, FIRST_TRY);

    // Assert
    await expect(run).rejects.toThrow();
    expect(ended.mock.calls).toEqual([['demo', 'retry', WAITED_MS]]);
  });

  it('counts a throw on the last attempt as failed', async () => {
    // Arrange
    handle.mockRejectedValue(new Error('boom'));

    // Act
    await build().processor.run(DATA, LAST_TRY);

    // Assert
    expect(ended.mock.calls).toEqual([['demo', 'failed', WAITED_MS]]);
  });

  it('counts no failure of a webhook that ended meanwhile', async () => {
    // Arrange
    handle.mockRejectedValue(new Error('boom'));
    finish.mockResolvedValue(false);

    // Act
    await build().processor.run(DATA, LAST_TRY);

    // Assert
    expect(ended).not.toHaveBeenCalled();
  });

  it('leaves a failure it could not record to the reconciler, which counts it', async () => {
    // Arrange
    handle.mockRejectedValue(new Error('boom'));
    finish.mockRejectedValue(new Error('database down'));

    // Act
    const run = build().processor.run(DATA, LAST_TRY);

    // Assert
    await expect(run).rejects.toThrow('database down');
    expect(ended).not.toHaveBeenCalled();
  });

  it('counts nothing for a webhook that is already over', async () => {
    // Act
    await build('processed').processor.run(DATA, FIRST_TRY);

    // Assert
    expect(ended).not.toHaveBeenCalled();
  });

  describe('once the reconciler gives up on it', () => {
    const job: DueInboundJob = {
      queue: 'inbound-webhooks',
      provider: 'demo',
      data: DATA,
      attempts: 10,
      stuckSince: RECEIVED_AT,
    };
    const giveUp = () => build().source.markExhausted(job, new Date(NOW));

    it('counts it as failed', async () => {
      // Act
      const given = await giveUp();

      // Assert
      expect(given).toBe(true);
      expect(ended.mock.calls).toEqual([['demo', 'failed', WAITED_MS]]);
    });

    it('counts nothing when it was over already or could not be ended', async () => {
      // Arrange
      finish.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('database down'));

      // Act
      const given = await giveUp();

      // Assert
      expect(given).toBe(false);
      await expect(giveUp()).rejects.toThrow('database down');
      expect(ended).not.toHaveBeenCalled();
    });
  });
});
