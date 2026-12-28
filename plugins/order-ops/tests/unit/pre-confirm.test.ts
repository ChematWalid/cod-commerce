import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import {
  type PreConfirmAnswer,
  type PreConfirmCheck,
  type PreConfirmResult,
  runPreConfirmChecks,
} from '../../domain/pre-confirm';

interface Ctx {
  readonly requestId: string;
}
interface Scope {
  readonly businessId: string;
}
interface Order {
  readonly codOrderId: string;
}
type Check = PreConfirmCheck<Ctx, Scope, Order>;

const input = { ctx: { requestId: 'r1' }, scope: { businessId: '11' }, order: { codOrderId: '501' } };
const answering = (id: string, result: PreConfirmResult): Check => ({ id, check: () => Promise.resolve(result) });

describe('runPreConfirmChecks', () => {
  it('lets the confirm through with no warning when no check is registered', async () => {
    // Act
    const outcome = await runPreConfirmChecks([], input);

    // Assert
    expect(outcome).toEqual({ warnings: [] });
  });

  it('passes the confirm context, scope and order to every check', async () => {
    // Arrange
    const seen: unknown[] = [];
    const recording: Check = {
      id: 'recording',
      check: (ctx, scope, order) => {
        seen.push([ctx, scope, order]);
        return Promise.resolve({ kind: 'ok' });
      },
    };

    // Act
    await runPreConfirmChecks([recording], input);

    // Assert
    expect(seen).toEqual([[input.ctx, input.scope, input.order]]);
  });

  it('collects every warning, in registration order', async () => {
    // Arrange
    const checks = [
      answering('stock', { kind: 'warn', message: 'Low stock', lines: ['l1'] }),
      answering('ok', { kind: 'ok' }),
      answering('price', { kind: 'warn', message: 'Old price', lines: ['l2', 'l3'] }),
    ];

    // Act
    const outcome = await runPreConfirmChecks(checks, input);

    // Assert
    expect(outcome).toEqual({
      warnings: [
        { checkId: 'stock', message: 'Low stock', lines: ['l1'] },
        { checkId: 'price', message: 'Old price', lines: ['l2', 'l3'] },
      ],
    });
  });

  it('blocks with the first blocking check in registration order and keeps the warnings', async () => {
    // Arrange
    const checks = [
      answering('stock', { kind: 'warn', message: 'Low stock', lines: ['l1'] }),
      answering('blacklist', { kind: 'block', reason: 'Buyer is blacklisted' }),
      answering('fraud', { kind: 'block', reason: 'Fraud score' }),
    ];

    // Act
    const outcome = await runPreConfirmChecks(checks, input);

    // Assert
    expect(outcome.blocked).toEqual({ checkId: 'blacklist', reason: 'Buyer is blacklisted' });
    expect(outcome.warnings).toHaveLength(1);
  });

  it.each([
    ['rejects', (): Promise<PreConfirmResult> => Promise.reject(new Error('stock service down'))],
    [
      'throws synchronously',
      (): Promise<PreConfirmResult> => {
        throw new Error('bad wiring');
      },
    ],
  ])('turns a check that %s into a typed block, never a silent pass', async (_label, check) => {
    // Arrange
    const checks: Check[] = [answering('ok', { kind: 'ok' }), { id: 'stock', check }];

    // Act
    const outcome = await runPreConfirmChecks(checks, input);

    // Assert
    expect(outcome.blocked).toEqual({
      checkId: 'stock',
      reason: ORDER_OPS_ERROR_CODES.PRE_CONFIRM_CHECK_FAILED,
    });
  });

  it('warns that it could not check, instead of blocking, when a check that only warns fails', async () => {
    const heard: PreConfirmAnswer[] = [];
    const checks: Check[] = [
      { id: 'stock', warningIfItFails: 'stock.not-checked', check: () => Promise.reject(new TypeError('boom')) },
      answering('price', { kind: 'warn', message: 'Old price', lines: [] }),
    ];

    const outcome = await runPreConfirmChecks(checks, input, (answer) => heard.push(answer));

    expect(outcome).toEqual({
      warnings: [
        { checkId: 'stock', message: 'stock.not-checked', lines: [] },
        { checkId: 'price', message: 'Old price', lines: [] },
      ],
    });
    expect(heard[0]).toEqual({ checkId: 'stock', result: 'failed', failure: 'TypeError' });
  });

  it('runs one check after the other, since they share the one connection of the confirm', async () => {
    const steps: string[] = [];
    const slow = (id: string): Check => ({
      id,
      check: async () => {
        steps.push(`${id} starts`);
        await Promise.resolve();
        steps.push(`${id} ends`);
        return { kind: 'ok' };
      },
    });

    await runPreConfirmChecks([slow('a'), slow('b')], input);

    expect(steps).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
  });

  it("keeps a failed check's error name and code only, never its message, which may quote buyer values", async () => {
    // Arrange
    class QueryFailedError extends Error {
      readonly code = '23505';
    }
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test rejects with a non-Error on purpose
    const failing = (error: unknown): Check => ({ id: 'stock', check: () => Promise.reject(error) });

    // Act
    const failures: unknown[] = [];
    for (const error of [new QueryFailedError('phone 0555123456 taken'), new Error('address Rue 1'), 'plain text']) {
      await runPreConfirmChecks([failing(error)], input, (answer) => {
        failures.push('failure' in answer ? answer.failure : null);
      });
    }

    // Assert
    expect(failures).toEqual(['QueryFailedError code=23505', 'Error', 'non-error']);
  });

  it('tells the observer every answer, the block that lost and a check that threw included', async () => {
    // Arrange
    const heard: [string, string][] = [];
    const checks = [
      answering('a', { kind: 'ok' }),
      answering('b', { kind: 'warn', message: 'stock.low', lines: [] }),
      answering('c', { kind: 'block', reason: 'stock.out' }),
      answering('d', { kind: 'block', reason: 'phone.banned' }),
      { id: 'e', check: () => Promise.reject(new TypeError('boom')) },
    ];

    // Act
    await runPreConfirmChecks(checks, input, ({ checkId, result }) => heard.push([checkId, result]));

    // Assert
    expect(heard).toEqual([
      ['a', 'ok'],
      ['b', 'warn'],
      ['c', 'block'],
      ['d', 'block'],
      ['e', 'failed'],
    ]);
  });
});
