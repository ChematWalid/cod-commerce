import { Logger, type RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderBulkActions } from '../../api/order-bulk-actions';
import type { OrderActions } from '../../api/order-actions';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';
import { CodOrderRowMissingError, IllegalTransitionError, OrderNotFoundError } from '../../domain/errors';

const CTX = {} as RequestContext;

/** An `OrderActions` stand-in that records each call and fails the ids `failures` names. */
function fakeActions(failures: Readonly<Record<string, Error>> = {}) {
  const calls: string[] = [];
  const answer = (call: string, id: unknown) => {
    calls.push(call);
    const failure = failures[String(id)];
    return failure === undefined ? Promise.resolve({ id }) : Promise.reject(failure);
  };
  const fake = {
    setStatus: (_ctx: RequestContext, id: unknown, body: unknown) =>
      answer(`set ${String(id)} ${JSON.stringify(body)}`, id),
    cancel: (_ctx: RequestContext, id: unknown, body: unknown) =>
      answer(`cancel ${String(id)} ${JSON.stringify(body)}`, id),
  };
  const meter = new InMemoryOrderOpsMeter();
  return { calls, meter, bulk: new OrderBulkActions(fake as unknown as OrderActions, meter) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the bulk status change', () => {
  it('runs one set-status per id, in order, and answers each id once in request order', async () => {
    // Arrange
    const { calls, bulk } = fakeActions();

    // Act
    const results = await bulk.setStatus(CTX, { ids: ['3', '1', '3', '2'], status: 'confirmed' });

    // Assert
    expect(calls).toEqual([
      'set 3 {"status":"confirmed"}',
      'set 1 {"status":"confirmed"}',
      'set 2 {"status":"confirmed"}',
    ]);
    expect(results).toEqual([
      { id: '3', ok: true },
      { id: '1', ok: true },
      { id: '2', ok: true },
    ]);
  });

  it('routes canceled through the cancel action with its reason and note', async () => {
    // Arrange
    const { calls, bulk } = fakeActions();

    // Act
    await bulk.setStatus(CTX, { ids: ['5'], status: 'canceled', cancelReasonId: '42', note: 'No answer' });

    // Assert
    expect(calls).toEqual(['cancel 5 {"cancelReasonId":"42","note":"No answer"}']);
  });

  it('answers a refused order with its code and goes on with the rest', async () => {
    // Arrange
    const { calls, bulk } = fakeActions({
      '1': new OrderNotFoundError(),
      '2': new IllegalTransitionError('Shipped', 'Pending'),
    });

    // Act
    const results = await bulk.setStatus(CTX, { ids: ['1', '2', '3'], status: 'pending' });

    // Assert
    expect(calls).toHaveLength(3);
    expect(results).toEqual([
      { id: '1', ok: false, code: 'order-ops.order-not-found' },
      { id: '2', ok: false, code: 'order-ops.illegal-transition' },
      { id: '3', ok: true },
    ]);
  });

  it('rethrows a fault that is no refusal of the order', async () => {
    // Arrange
    const unmapped = fakeActions({ '1': new CodOrderRowMissingError('1') });
    const crash = fakeActions({ '1': new Error('connection lost') });

    // Act
    const answers = [
      unmapped.bulk.setStatus(CTX, { ids: ['1', '2'], status: 'confirmed' }),
      crash.bulk.setStatus(CTX, { ids: ['1', '2'], status: 'confirmed' }),
    ];

    // Assert
    await expect(answers[0]).rejects.toBeInstanceOf(CodOrderRowMissingError);
    await expect(answers[1]).rejects.toThrow('connection lost');
    expect(crash.calls).toHaveLength(1);
  });

  it('refuses a body breaking the shared schema before touching any order', async () => {
    // Arrange
    const { calls, bulk } = fakeActions();
    const tooMany = Array.from({ length: 101 }, (_, index) => String(index + 1));

    // Act
    const answer = bulk.setStatus(CTX, { ids: tooMany, status: 'confirmed' });

    // Assert
    await expect(answer).rejects.toMatchObject({ code: 'order-ops.invalid-input' });
    expect(calls).toEqual([]);
  });

  it('logs the counts only, never an id', async () => {
    // Arrange
    const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);
    const { bulk } = fakeActions({ '1234567': new OrderNotFoundError() });

    // Act
    await bulk.setStatus(CTX, { ids: ['1234567', '7654321'], status: 'confirmed' });

    // Assert
    const logged = info.mock.calls.map(([message]) => message);
    expect(logged).toContainEqual(JSON.stringify({ event: 'order-bulk.done', action: 'confirmed', ok: 1, refused: 1 }));
    expect(logged.join()).not.toMatch(/1234567|7654321/);
  });

  it.each([
    ['confirmed', 'confirmed'],
    ['canceled', 'canceled'],
    ['pending', 'pending'],
    ['Called twice', 'custom'],
  ])('counts each order of a %s change by its outcome under the action %s', async (status, action) => {
    // Arrange
    const { meter, bulk } = fakeActions({ '2': new OrderNotFoundError() });

    // Act
    await bulk.setStatus(CTX, { ids: ['1', '2'], status });

    // Assert
    expect(meter.bulk).toEqual([`${action}:ok`, `${action}:refused`]);
  });
});
