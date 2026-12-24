import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { faultOf, refusalCodeOf, ReturnRefusalError } from '../../domain/errors';

/** TypeORM's shape: the Postgres error is inside. */
class QueryFailedError extends Error {
  constructor(readonly driverError: { readonly code: string }) {
    super('duplicate key (phone)=(+213555000001)');
  }
}

describe('what a failure may say of itself', () => {
  it.each([
    [
      'a Postgres error by its SQLSTATE',
      new QueryFailedError({ code: '23514' }),
      { errorClass: 'QueryFailedError', sqlState: '23514' },
    ],
    ['a socket error by its class only', Object.assign(new Error('x'), { code: 'EPIPE' }), { errorClass: 'Error' }],
    ['a value that is no error', 'phone +213555000001', { errorClass: 'string' }],
  ])('names %s, never its message', (_case, error, facts) => {
    expect(faultOf(error)).toEqual(facts);
  });

  it('is a refusal for our own codes but not for a fault', () => {
    expect(refusalCodeOf(new ReturnRefusalError(C.NOT_RETURNED))).toBe(C.NOT_RETURNED);
    expect(refusalCodeOf(new ReturnRefusalError(C.INTERNAL))).toBeUndefined();
    expect(refusalCodeOf(new QueryFailedError({ code: '23514' }))).toBeUndefined();
  });
});
