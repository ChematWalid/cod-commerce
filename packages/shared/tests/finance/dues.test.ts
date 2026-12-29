import { describe, expect, it } from 'vitest';
import {
  FINANCE_AMOUNT_MAX,
  LEDGER_PAGE_SIZE,
  refundAmountBodySchema,
  refundCorrectionBodySchema,
  refundEntryKindSchema,
  refundPaymentBodySchema,
  refundsQuerySchema,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('the body that pays a refund', () => {
  const day = { occurredAt: '2026-01-15T10:00:00Z' };
  const body = { kind: 'payment', amount: 200, walletId: '7', method: 'cash', ...day, idempotencyKey };

  it.each([
    [true, {}],
    [true, { method: 'bank-transfer', note: 'at the shop' }],
    [true, { amount: FINANCE_AMOUNT_MAX }],
    [false, { amount: 0 }],
    [false, { amount: FINANCE_AMOUNT_MAX + 1 }],
    [false, { method: 'cheque' }],
    [false, { walletId: undefined }],
    [false, { occurredAt: undefined }],
    [false, { occurredAt: '2026-01-15' }],
    [false, { idempotencyKey: undefined }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(refundPaymentBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body that corrects a payment', () => {
  const body = { kind: 'correction', correctsId: '9', amount: 200, note: 'typed twice', idempotencyKey };

  it.each([
    [true, {}],
    [false, { amount: 0 }],
    [false, { note: undefined }],
    [false, { note: ' ' }],
    [false, { correctsId: undefined }],
    [false, { occurredAt: '2026-01-15T10:00:00Z' }],
    [false, { walletId: '7' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(refundCorrectionBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body that changes what is refunded', () => {
  const body = { kind: 'amount', amount: 300, seen: 500, note: 'agreed on the phone', idempotencyKey };

  it.each([
    [true, {}],
    [true, { amount: 0 }],
    [true, { seen: 0 }],
    [false, { seen: undefined }],
    [false, { amount: -1 }],
    [false, { note: undefined }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(refundAmountBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the refunds that are asked for', () => {
  it('are the owed ones when nothing is said, a page at a time', () => {
    expect(refundsQuerySchema.parse({})).toEqual({ state: 'owed', limit: LEDGER_PAGE_SIZE });
  });

  it('may be those to look at again', () => {
    expect(takes(refundsQuerySchema, { state: 'to-review' })).toBe(true);
  });

  it('are never in a state of compensations', () => {
    expect(takes(refundsQuerySchema, { state: 'to-answer' })).toBe(false);
  });
});

it('names only the entries staff write', () => {
  const kinds = ['payment', 'correction', 'amount', 'proposal', 'reversed', 'given-back', 'kept'];

  expect(kinds.filter((kind) => takes(refundEntryKindSchema, { kind }))).toEqual(['payment', 'correction', 'amount']);
});
