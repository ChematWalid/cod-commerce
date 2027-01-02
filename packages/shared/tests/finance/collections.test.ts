import { describe, expect, it } from 'vitest';
import {
  COLLECTION_DIFFERENCES,
  COLLECTION_ORDER_IDS_MAX,
  collectionBodySchema,
  collectionsQuerySchema,
  collectionUndoBodySchema,
  FINANCE_AMOUNT_MAX,
  heldOrdersQuerySchema,
  LEDGER_PAGE_SIZE,
  openingBalanceBodySchema,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const idsOf = (count: number): string[] => Array.from({ length: count }, (_none, index) => String(index + 1));
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('the reasons a payout differs from what was expected (D6314)', () => {
  it('each have a sign and a place in profit', () => {
    expect(COLLECTION_DIFFERENCES).toEqual({
      'delivery-fees': { sign: 'minus', profitLine: 'carrier-delivery-fees' },
      'missing-parcels': { sign: 'minus', profitLine: null },
      'before-tracking': { sign: 'plus', profitLine: null },
      other: { sign: 'either', profitLine: 'unpaid-cash' },
    });
  });
});

describe('the body that records what a carrier paid', () => {
  const body = { deliveryAgentId: '8', walletId: '7', heldKey: 'abc.200', idempotencyKey };
  const line = { category: 'other', amount: -1_000 };

  it.each<[boolean, object]>([
    [true, {}],
    [true, { walletId: null, amount: 0, charges: 0, note: 'by hand' }],
    [true, { charges: -350 }],
    [true, { occurredAt: '2026-01-31T10:00:00+01:00' }],
    [false, { occurredAt: '2026-01-31' }],
    [true, { differences: [line, { category: 'missing-parcels', amount: -2_000, orderIds: ['4'] }] }],
    [true, { leaveOutOrderIds: idsOf(COLLECTION_ORDER_IDS_MAX) }],
    [false, { leaveOutOrderIds: idsOf(COLLECTION_ORDER_IDS_MAX + 1) }],
    [false, { walletId: undefined }],
    [false, { heldKey: undefined }],
    [false, { heldKey: '' }],
    [false, { amount: -1 }],
    [false, { amount: FINANCE_AMOUNT_MAX + 1 }],
    [false, { charges: 1.5 }],
    [false, { differences: [{ ...line, category: 'tips' }] }],
    [false, { differences: [{ ...line, amount: 0 }] }],
    [false, { differences: [{ category: 'missing-parcels', amount: -2_000, orderIds: [] }] }],
    [false, { differences: Array.from({ length: 5 }, () => line) }],
    [false, { businessId: '9' }],
    [false, { idempotencyKey: undefined }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(collectionBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body of an opening balance', () => {
  const body = {
    ...{ deliveryAgentId: '8', deliveredBefore: '2026-12-01', heldKey: 'abc.0', note: 'before we began' },
    idempotencyKey,
  };

  it.each<[boolean, object]>([
    [true, {}],
    [false, { note: undefined }],
    [false, { deliveredBefore: '2026-12-01T10:00:00Z' }],
    [false, { deliveredBefore: undefined }],
    [false, { walletId: '7' }],
    [false, { occurredAt: '2026-11-30T10:00:00Z' }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(openingBalanceBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the other requests about payouts', () => {
  it('need a note to undo one', () => {
    expect(takes(collectionUndoBodySchema, { note: 'counted twice', idempotencyKey })).toBe(true);
    expect(takes(collectionUndoBodySchema, { idempotencyKey })).toBe(false);
  });

  it('page in pages of the usual size', () => {
    expect(collectionsQuerySchema.parse({ cursor: '5' })).toEqual({ cursor: '5', limit: LEDGER_PAGE_SIZE });
    expect(heldOrdersQuerySchema.parse({ deliveredBefore: '2026-12-01' })).toEqual({
      ...{ deliveredBefore: '2026-12-01', limit: LEDGER_PAGE_SIZE },
    });
    expect(takes(heldOrdersQuerySchema, { cursor: 'x' })).toBe(false);
  });
});
