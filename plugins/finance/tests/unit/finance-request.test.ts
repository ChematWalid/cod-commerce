import { FINANCE_ERROR_CODES as C, movementBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { keyedRequestOf, walletIdOf } from '../../api/finance-request';

const BODY = { kind: 'spend', walletId: '7', amount: 5, idempotencyKey: '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11' };
const hashOf = (target: string, body: unknown): string =>
  keyedRequestOf(movementBodySchema, target, body).request.bodyHash;

describe('the request behind an idempotency key', () => {
  it('is the same whatever the order of its fields', () => {
    expect(hashOf('movement', Object.fromEntries(Object.entries(BODY).reverse()))).toBe(hashOf('movement', BODY));
  });

  it('is another one with another field or another route', () => {
    const hashes = [hashOf('movement', BODY), hashOf('movement', { ...BODY, amount: 6 }), hashOf('transfer', BODY)];

    expect(new Set(hashes).size).toBe(3);
  });

  it('keeps the key out of what is recorded', () => {
    const { input, request } = keyedRequestOf(movementBodySchema, 'movement', BODY);

    expect(input).toEqual({ kind: 'spend', walletId: '7', amount: 5 });
    expect(request.key).toBe(BODY.idempotencyKey);
  });

  it('answers a malformed wallet id like an unknown one', () => {
    expect(() => walletIdOf('7; drop')).toThrow(expect.objectContaining({ code: C.WALLET_NOT_FOUND }) as Error);
  });
});
