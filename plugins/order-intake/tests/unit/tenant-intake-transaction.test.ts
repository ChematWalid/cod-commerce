import type { TenantTransaction } from '@cod/plugin-tenancy';
import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger, type RequestContext, type TransactionalConnection } from '@vendure/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntakeTransaction } from '../../application/intake-transaction';
import { OrderDbConflictSignals } from '../../infrastructure/order-db-conflict.signals';
import { TenantIntakeTransaction } from '../../infrastructure/tenant-intake-transaction.adapter';
import { aPlacement } from '../support/placement-fixtures';
import { A_CONTEXT, A_HOLD_ID, recordingTransactionPorts, type StepLog } from '../support/recording-ports';

let failAdd = false;
const counted: { name: string; value: number; labels: unknown }[] = [];

const deadlock = () =>
  Object.assign(new Error('Key (phone)=(+213555123456)'), { driverError: { code: '40P01', message: 'deadlock' } });

/** The adapter over a database whose first `conflicts` transactions Postgres aborts once their work ran. */
function adapterOver({ conflicts = 0, inTransaction = false, failure = deadlock() as Error }) {
  let left = conflicts;
  const run = vi.fn(async (_ctx: unknown, _scope: unknown, work: (txCtx: RequestContext) => Promise<unknown>) => {
    const result = await work({} as RequestContext);
    left -= 1;
    if (left >= 0) throw failure;
    return result;
  });
  const repository = { queryRunner: { isTransactionActive: inTransaction }, query: () => Promise.resolve([]) };
  const connection = { getRepository: () => repository } as unknown as TransactionalConnection;
  const transactions = { run } as unknown as TenantTransaction;
  return { adapter: new TenantIntakeTransaction(transactions, connection, new OrderDbConflictSignals()), run };
}

const { scope } = aPlacement();
const labelsOf = () => counted.map(({ labels }) => labels);

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => {
          if (failAdd) throw new Error('broken sdk');
          counted.push({ name, value, labels });
        },
      }),
    }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  failAdd = false;
  counted.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the intake transaction on a lock conflict (#607, D5118)', () => {
  it('runs the whole transaction again after a deadlock and answers the second try', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { adapter, run } = adapterOver({ conflicts: 1 });
    const work = vi.fn(() => Promise.resolve('placed'));

    // Act
    const answer = await adapter.run(A_CONTEXT, scope, work);

    // Assert
    expect(answer).toBe('placed');
    expect([run.mock.calls.length, work.mock.calls.length]).toEqual([2, 2]);
    expect(counted).toEqual([
      { name: 'order_db_conflict_total', value: 1, labels: { flow: 'checkout', outcome: 'retried' } },
    ]);
    // The code only: the error's message may quote a buyer's phone.
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'order_db_conflict', flow: 'checkout', outcome: 'retried', code: '40P01' },
    ]);
  });

  it('rethrows the third conflict', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const failure = deadlock();
    const { adapter, run } = adapterOver({ conflicts: 3, failure });

    // Act
    const failed = adapter.run(A_CONTEXT, scope, () => Promise.resolve('placed'));

    // Assert
    await expect(failed).rejects.toBe(failure);
    expect(run).toHaveBeenCalledTimes(3);
    expect(labelsOf()).toEqual(['retried', 'retried', 'gave_up'].map((outcome) => ({ flow: 'checkout', outcome })));
  });

  it("does not retry inside a caller's transaction, which Postgres already aborted", async () => {
    // Arrange
    const failure = deadlock();
    const { adapter, run } = adapterOver({ conflicts: 1, inTransaction: true, failure });

    // Act
    const failed = adapter.run(A_CONTEXT, scope, () => Promise.resolve('placed'));

    // Assert
    await expect(failed).rejects.toBe(failure);
    expect(run).toHaveBeenCalledTimes(1);
    // The caller's own handler counts it (`flow="action"`).
    expect(counted).toEqual([]);
  });

  it('does not retry any other failure', async () => {
    // Arrange
    const failure = Object.assign(new Error('duplicate key'), { driverError: { code: '23505' } });
    const { adapter, run } = adapterOver({ conflicts: 1, failure });

    // Act
    const failed = adapter.run(A_CONTEXT, scope, () => Promise.resolve('placed'));

    // Assert
    await expect(failed).rejects.toBe(failure);
    expect(run).toHaveBeenCalledTimes(1);
    expect(counted).toEqual([]);
  });

  it('releases a hold on the second try, deleting it again in the new transaction', async () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const steps: StepLog = [];
    const { adapter } = adapterOver({ conflicts: 1 });
    const placement = new IntakeTransaction({ ...recordingTransactionPorts(steps), transactions: adapter });

    // Act
    const outcome = await placement.place(A_CONTEXT, { ...aPlacement(), releasesHoldId: A_HOLD_ID });

    // Assert
    expect(outcome).toMatchObject({ kind: 'placed' });
    expect(steps.filter((step) => step === `deleteHold:${A_HOLD_ID}`)).toHaveLength(2);
  });

  it('still retries when the meter throws', async () => {
    // Arrange
    failAdd = true;
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { adapter } = adapterOver({ conflicts: 1 });

    // Act
    const answer = await adapter.run(A_CONTEXT, scope, () => Promise.resolve('placed'));

    // Assert
    expect(answer).toBe('placed');
  });

  it('starts both outcomes at 0 at bootstrap, so the first conflict has an increase', () => {
    // Act
    new OrderDbConflictSignals().onApplicationBootstrap();

    // Assert
    expect(counted.map(({ value, labels }) => [value, labels])).toEqual([
      [0, { flow: 'checkout', outcome: 'retried' }],
      [0, { flow: 'checkout', outcome: 'gave_up' }],
    ]);
  });
});
