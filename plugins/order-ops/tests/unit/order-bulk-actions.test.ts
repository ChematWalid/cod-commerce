import type { PreConfirmWarning } from '@cod/shared';
import { ForbiddenError, Logger, type RequestContext } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderBulkActions } from '../../api/order-bulk-actions';
import type { OrderActions } from '../../api/order-actions';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';
import { CodOrderRowMissingError, IllegalTransitionError, OrderNotFoundError } from '../../domain/errors';

const CTX = {} as RequestContext;

/** An `OrderActions` stand-in that records each call and fails the ids `failures` names. */
function fakeActions(
  failures: Readonly<Record<string, Error>> = {},
  warned: Readonly<Record<string, readonly PreConfirmWarning[]>> = {},
) {
  const calls: string[] = [];
  const answer = (call: string, id: unknown) => {
    calls.push(call);
    const failure = failures[String(id)];
    return failure === undefined
      ? Promise.resolve({ id, warnings: warned[String(id)] ?? [] })
      : Promise.reject(failure);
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

  it('says which confirmed orders came with a warning', async () => {
    const warning = { checkId: 'stock', message: 'stock.short', lines: ['Shawl'] };
    const { bulk } = fakeActions({}, { '2': [warning] });

    const results = await bulk.setStatus(CTX, { ids: ['1', '2'], status: 'confirmed' });

    expect(results).toEqual([
      { id: '1', ok: true },
      { id: '2', ok: true, warnings: [warning] },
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

  it('answers an order the caller may not change as not found, without logging a fault', async () => {
    // Arrange
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const { bulk } = fakeActions({ '1': new ForbiddenError() });

    // Act
    const results = await bulk.setStatus(CTX, { ids: ['1', '2'], status: 'pending' });

    // Assert
    expect(results).toEqual([
      { id: '1', ok: false, code: 'order-ops.order-not-found' },
      { id: '2', ok: true },
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it('answers a fault that is no refusal as bulk-internal and goes on with the rest', async () => {
    // Arrange
    const { calls, bulk } = fakeActions({
      '1': new CodOrderRowMissingError('1'),
      '2': new Error('connection lost'),
    });

    // Act
    const results = await bulk.setStatus(CTX, { ids: ['1', '2', '3'], status: 'confirmed' });

    // Assert
    expect(calls).toHaveLength(3);
    expect(results).toEqual([
      { id: '1', ok: false, code: 'order-ops.bulk-internal' },
      { id: '2', ok: false, code: 'order-ops.bulk-internal' },
      { id: '3', ok: true },
    ]);
  });

  it('logs a fault by its error class only, never its message or the id', async () => {
    // Arrange
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const { bulk } = fakeActions({ '1234567': new Error('phone 0555123456 lost') });

    // Act
    await bulk.setStatus(CTX, { ids: ['1234567'], status: 'confirmed' });

    // Assert
    const logged = error.mock.calls.map(([message]) => message).join();
    expect(logged).toContain('"errorClass":"Error"');
    expect(logged).not.toMatch(/1234567|0555123456|lost/);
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
