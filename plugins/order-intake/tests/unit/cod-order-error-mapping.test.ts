import { ForbiddenError, InternalServerError, UserInputError } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { withCodOrderErrors } from '../../api/cod-order-error-mapping';
import { CodOrderCursorInvalidError, CodOrderStoreRefusedError } from '../../domain/cod-order-list';
import { CodOrderFilterInvalidError } from '../../domain/cod-order-list-filter';

/** What a driver fault may say: SQL, a value or a host, none of which may reach a client (D2136). */
const DRIVER_TEXT = 'date/time field value out of range: "2026-02-30T00:00:00.000000Z" at pgbouncer:6432';

const failureOf = async (thrown: unknown): Promise<unknown> =>
  withCodOrderErrors(() => Promise.reject(thrown as Error)).then(
    () => undefined,
    (error: unknown) => error,
  );

describe('the codOrders error mapping (§3a.8)', () => {
  it('answers a refused store as forbidden and an unknown cursor or filter as a validation error', async () => {
    // Arrange
    const refused = new CodOrderStoreRefusedError();
    const cursor = new CodOrderCursorInvalidError();
    const filter = new CodOrderFilterInvalidError();

    // Act
    const answers = await Promise.all([failureOf(refused), failureOf(cursor), failureOf(filter)]);

    // Assert
    expect(answers[0]).toBeInstanceOf(ForbiddenError);
    expect(answers[1]).toBeInstanceOf(UserInputError);
    expect(answers[2]).toBeInstanceOf(UserInputError);
  });

  it('answers any other fault as a generic internal error that carries no driver text', async () => {
    // Arrange
    const fault = new Error(DRIVER_TEXT);
    fault.name = 'QueryFailedError';

    // Act
    const answer = await failureOf(fault);

    // Assert
    expect(answer).toBeInstanceOf(InternalServerError);
    expect(JSON.stringify(answer)).not.toContain('out of range');
    expect((answer as Error).message).not.toContain('out of range');
  });
});
