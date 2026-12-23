import { EventBus, JobQueueService, Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthEmailDelivery } from '../../application/auth-email-delivery';
import type { PasswordResetService } from '../../application/password-reset.service';
import { AUTH_EMAIL_ATTEMPTS } from '../../domain/constants';
import { AuthEmailDeliveryError } from '../../domain/email';
import {
  AuthEmailJobs,
  AuthEmailRequestedEvent,
  PasswordResetRequestedEvent,
} from '../../infrastructure/auth-email-queue';
import { RecordingAuthSignals } from '../fakes/recording-signals';

const SEALED = 'v1.sealed-payload-without-any-address';
const FAILURE = 'ECONNRESET';

type Process = (job: { data: { sealed: string; resetRequest?: true } }) => Promise<void>;
type Event = AuthEmailRequestedEvent | PasswordResetRequestedEvent;

/** The event bus and job queue the jobs class talks to, reduced to what it uses. */
function harness(options: { readonly queueFails?: boolean } = {}) {
  const listeners: ((event: Event) => void)[] = [];
  const events = {
    next: (event: Event): void => {
      listeners.forEach((listener) => {
        listener(event);
      });
    },
  };
  const added: { data: unknown; options: unknown }[] = [];
  let process: Process = () => Promise.reject(new Error('queue not created'));
  const eventBus = {
    ofType: (type: new (...args: never[]) => Event) => ({
      subscribe: (next: (event: Event) => void) => {
        listeners.push((event) => {
          if (event instanceof type) {
            next(event);
          }
        });
      },
    }),
  } as unknown as EventBus;
  const jobQueues = {
    createQueue: (config: { process: Process }) => {
      process = config.process;
      return Promise.resolve({
        add: (data: unknown, addOptions: unknown) => {
          if (options.queueFails === true) {
            return Promise.reject(new Error(FAILURE));
          }
          added.push({ data, options: addOptions });
          return Promise.resolve({});
        },
      });
    },
  } as unknown as JobQueueService;
  const delivery = { deliver: vi.fn(() => Promise.resolve('verification')) };
  const signals = new RecordingAuthSignals();
  const resets = { fulfil: vi.fn(() => Promise.resolve()) };
  const jobs = new AuthEmailJobs(
    jobQueues,
    eventBus,
    delivery as unknown as AuthEmailDelivery,
    resets as unknown as PasswordResetService,
  );
  Object.assign(jobs, { signals });
  return {
    jobs,
    signals,
    events,
    added,
    resets,
    delivery,
    run: (data: Parameters<Process>[0]['data']) => process({ data }),
  };
}

const ctx = {} as never;
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('AuthEmailJobs', () => {
  let errors: string[];

  beforeEach(() => {
    errors = [];
    vi.spyOn(Logger, 'error').mockImplementation((message: string) => {
      errors.push(message);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs an error carrying the kind when the queue is missing, and throws nothing', async () => {
    // Arrange
    const { jobs, events } = harness();
    // The state the class guards against: an event arrives while no queue handle is held.
    await jobs.onModuleInit();
    (jobs as unknown as { queue: undefined }).queue = undefined;

    // Act
    events.next(new AuthEmailRequestedEvent(ctx, SEALED, 'verification'));
    await settle();

    // Assert
    expect(errors).toHaveLength(1);
    expect(JSON.parse(errors[0] ?? '')).toEqual({ event: 'auth.email.failed', kind: 'verification', reason: 'Error' });
    expect(errors[0]).not.toContain(SEALED);
  });

  it('logs the kind when adding to the queue fails', async () => {
    // Arrange
    const { jobs, events } = harness({ queueFails: true });
    await jobs.onModuleInit();

    // Act
    events.next(new AuthEmailRequestedEvent(ctx, SEALED, 'password-changed'));
    await settle();

    // Assert
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('"kind":"password-changed"');
  });

  it('queues a forgot-password request as exactly {sealed, resetRequest}, with the retry budget', async () => {
    // Arrange
    const { jobs, events, added } = harness();
    await jobs.onModuleInit();

    // Act
    events.next(new PasswordResetRequestedEvent(ctx, SEALED));
    await settle();

    // Assert
    expect(added).toEqual([
      { data: { sealed: SEALED, resetRequest: true }, options: { retries: AUTH_EMAIL_ATTEMPTS - 1 } },
    ]);
  });

  it('queues a delivery request as {sealed} alone', async () => {
    // Arrange
    const { jobs, events, added } = harness();
    await jobs.onModuleInit();

    // Act
    events.next(new AuthEmailRequestedEvent(ctx, SEALED, 'verification'));
    await settle();

    // Assert
    expect(added.map((entry) => entry.data)).toEqual([{ sealed: SEALED }]);
  });

  it('logs no email and no address when fulfilReset fails, and rethrows so the queue retries', async () => {
    // Arrange
    const { jobs, resets, run } = harness();
    await jobs.onModuleInit();
    resets.fulfil.mockRejectedValueOnce(
      Object.assign(new Error('lookup of owner@example.test failed'), { name: 'LookupError' }),
    );

    // Act
    const outcome = await run({ sealed: SEALED, resetRequest: true }).catch((caught: unknown) => caught);

    // Assert
    expect((outcome as Error).name).toBe('LookupError');
    expect(errors).toEqual([
      JSON.stringify({ event: 'auth.email.failed', kind: 'password-reset', reason: 'LookupError' }),
    ]);
    expect(errors.join(' ')).not.toContain('example.test');
    expect(errors.join(' ')).not.toContain(SEALED);
  });
});

describe('AuthEmailJobs signals (#549)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts a sent email by kind, inside its span', async () => {
    // Arrange
    const { jobs, signals, run } = harness();
    await jobs.onModuleInit();

    // Act
    await run({ sealed: SEALED });

    // Assert
    expect(signals.seen).toEqual(['span:auth.email.send', 'email:verification:ok']);
  });

  it('counts and logs a failed attempt with no address, and rethrows', async () => {
    // Arrange
    const logged = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const { jobs, signals, delivery, run } = harness();
    await jobs.onModuleInit();
    delivery.deliver.mockRejectedValueOnce(new AuthEmailDeliveryError('password-reset', 'abc123', FAILURE));

    // Act
    await expect(run({ sealed: SEALED })).rejects.toBeInstanceOf(AuthEmailDeliveryError);

    // Assert
    expect(signals.seen).toContain('email:password-reset:failed');
    expect(JSON.parse(logged.mock.calls[0]?.[0] ?? '')).toEqual({
      event: 'auth.email.failed',
      kind: 'password-reset',
      recipient: 'abc123',
      reason: FAILURE,
    });
  });
});
