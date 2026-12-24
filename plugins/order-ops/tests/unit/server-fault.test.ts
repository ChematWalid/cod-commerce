import { NotFoundException } from '@nestjs/common';
import { type ConfigService, ForbiddenError, Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderOpsRestErrorFilter, withOrderOpsErrors } from '../../api/error-mapping';
import { OrderNotFoundError } from '../../domain/errors';

const BUYER_VALUE = '+213555000111';

/** A driver error as pg words it, quoting what the caller sent on two lines. */
const driverFault = (): Error => {
  const fault = new Error(`invalid input syntax for type bigint: "${BUYER_VALUE}"\nDETAIL: ${BUYER_VALUE}`);
  fault.name = 'QueryFailedError';
  return fault;
};

/** The filter on a fake REST request, with what it answered, logged and reported. */
function filterRun(error: Error) {
  const logged = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
  const reported: Error[] = [];
  const answers: { status: number; body: Record<string, unknown> }[] = [];
  const errorHandlers = [{ handleServerError: (fault: Error) => void reported.push(fault) }];
  const config = { systemOptions: { errorHandlers } } as unknown as ConfigService;
  const response = {
    status: (status: number) => ({ json: (body: Record<string, unknown>) => void answers.push({ status, body }) }),
  };
  const request = { url: '/orders', path: '/orders' };
  const http = { getRequest: () => request, getResponse: () => response };
  const host = { getType: () => 'http', switchToHttp: () => http };
  new OrderOpsRestErrorFilter(config).catch(error, host as never);
  return { answers, reported, logged: JSON.stringify(logged.mock.calls) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a fault of the server (#593)', () => {
  it('is answered as a bare 500, and logged and reported by its class and call sites, never its text', () => {
    // Act
    const { answers, reported, logged } = filterRun(driverFault());

    // Assert
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ status: 500, body: { message: 'The request could not be completed' } });
    expect(reported.map(({ name }) => name)).toEqual(['QueryFailedError']);
    expect(logged).toContain('QueryFailedError');
    expect(logged).toContain('server-fault.test.ts');
    expect(JSON.stringify([answers, logged, reported.map(({ message, stack }) => [message, stack])])).not.toContain(
      BUYER_VALUE,
    );
  });

  it('leaves every other answer as it was: a refusal, a permission and a Nest error', () => {
    // Act
    const statuses = [new OrderNotFoundError(), new ForbiddenError(), new NotFoundException('gone')].map(
      (error) => filterRun(error).answers.at(0)?.status,
    );

    // Assert
    expect(statuses).toEqual([404, 403, 404]);
  });

  it('reaches a GraphQL client without its text too', async () => {
    // Act
    const failure = await withOrderOpsErrors(() => Promise.reject(driverFault())).catch((error: unknown) => error);

    // Assert
    expect(failure).toMatchObject({ message: 'The request could not be completed' });
    expect((failure as Error).stack).not.toContain(BUYER_VALUE);
  });
});
