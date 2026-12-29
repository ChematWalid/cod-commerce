import { describe, expect, it } from 'vitest';
import {
  compensationAmountBodySchema,
  compensationEntryKindSchema,
  compensationGivenBackBodySchema,
  compensationKeptBodySchema,
  compensationsQuerySchema,
  LEDGER_PAGE_SIZE,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('the body that says what is expected for a lost parcel', () => {
  const body = { kind: 'amount', amount: 4_000, seen: null, idempotencyKey };

  it.each([
    [true, {}],
    [true, { seen: 4_500, amount: 0, note: 'they refuse' }],
    [false, { seen: undefined }],
    [false, { amount: -1 }],
    [false, { note: ' ' }],
    [false, { walletId: '7' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(compensationAmountBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body that gives money back', () => {
  const day = { occurredAt: '2026-01-15T10:00:00Z' };
  const body = { kind: 'given-back', amount: 1_000, walletId: '7', ...day, idempotencyKey };

  it.each([
    [true, {}],
    [true, { walletId: null, note: 'from the next payout' }],
    [false, { walletId: undefined }],
    [false, { amount: 0 }],
    [false, { occurredAt: undefined }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(compensationGivenBackBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body that keeps money', () => {
  const body = { kind: 'kept', amount: 500, note: 'they let us keep it', idempotencyKey };

  it.each([
    [true, {}],
    [false, { note: undefined }],
    [false, { amount: 0 }],
    [false, { walletId: '7' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(compensationKeptBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the compensations that are asked for', () => {
  it('are the owed ones when nothing is said, never in a state of refunds', () => {
    expect(compensationsQuerySchema.parse({})).toEqual({ state: 'owed', limit: LEDGER_PAGE_SIZE });
    const states = ['owed', 'to-answer', 'settled', 'overpaid', 'to-review'];
    expect(states.filter((state) => takes(compensationsQuerySchema, { state }))).toEqual([
      ...['owed', 'to-answer', 'settled'],
    ]);
  });
});

it('names only the entries staff write', () => {
  const kinds = ['payment', 'correction', 'amount', 'proposal', 'reversed', 'given-back', 'kept'];

  expect(kinds.filter((kind) => takes(compensationEntryKindSchema, { kind }))).toEqual([
    ...['payment', 'correction', 'amount', 'given-back', 'kept'],
  ]);
});
