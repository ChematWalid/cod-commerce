import { describe, expect, it } from 'vitest';
import { collectionBodySchema, collectionPreviewBodySchema } from '../src/finance/collections';

const DRAFT = { deliveryAgentId: '8', heldKey: 'k' };
const SAVED = { ...DRAFT, walletId: null, idempotencyKey: '6f1f7c52-6a53-4f0e-8c5c-1f3f0d1a2b3c' };
const MISSING = { category: 'missing-parcels', amount: -2_000, orderIds: ['1'] };

describe('the reasons of a collection', () => {
  it.each([
    ['a fee that brings money', [{ category: 'delivery-fees', amount: 100 }]],
    ['money from before that is missing', [{ category: 'before-tracking', amount: -100 }]],
    [
      'one category twice',
      [
        { category: 'other', amount: -100 },
        { category: 'other', amount: -100 },
      ],
    ],
  ])('are refused alike while typing and when saved: %s', (_case, differences) => {
    expect(collectionPreviewBodySchema.safeParse({ ...DRAFT, differences }).success).toBe(false);
    expect(collectionBodySchema.safeParse({ ...SAVED, differences }).success).toBe(false);
  });

  it('name missing parcels only when saved, where their orders are named too', () => {
    const unnamed = { category: MISSING.category, amount: MISSING.amount };

    expect(collectionBodySchema.safeParse({ ...SAVED, differences: [MISSING] }).success).toBe(true);
    expect(collectionPreviewBodySchema.safeParse({ ...DRAFT, differences: [MISSING] }).success).toBe(false);
    expect(collectionPreviewBodySchema.safeParse({ ...DRAFT, differences: [unnamed] }).success).toBe(false);
  });
});

describe('an opening balance as typed so far', () => {
  it('has a day and the orders left out, and nothing of a payment', () => {
    const opening = { ...DRAFT, deliveredBefore: '2026-12-01', leaveOutOrderIds: ['1'] };

    expect(collectionPreviewBodySchema.parse(opening)).toEqual(opening);
    expect(collectionPreviewBodySchema.safeParse({ ...opening, amount: 5 }).success).toBe(false);
  });
});
