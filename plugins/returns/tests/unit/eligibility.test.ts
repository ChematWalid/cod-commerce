import type { ExchangeReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { exchangeRefusalOf, type ExchangeStanding } from '../../domain/eligibility';

const AT = new Date('2026-12-20T10:00:00Z');
const LINE = {
  ...{ id: '1', itemId: '1', componentId: null, productId: '70', variantId: '7', quantity: 2 },
  ...{ label: 'Red / M', pack: null, total: 2_000, acceptedQuantity: null },
};
const ORDER = { status: 'Delivered', deliveredAt: AT, returnedAt: null, lostAt: null, items: [LINE] } as const;
const READY: ExchangeStanding = { order: ORDER, returns: [], delivered: { canExchange: true }, earlier: [] };

const returned = (state: 'planned' | 'open' | 'processed' | 'void', quantity: number) => ({
  kind: 'after-delivery' as const,
  state,
  items: [{ itemId: '1', componentId: null, productId: '70', variantId: '7', quantity, refusedQuantity: 0 }],
});

describe('whether an order can be exchanged (D5309)', () => {
  it.each<[string, Partial<ExchangeStanding>]>([
    ['delivered, with everything left', {}],
    ['with one unit returned and one left', { returns: [returned('processed', 1)] }],
    [
      'whose earlier exchange was cancelled or came back',
      { returns: [returned('void', 2)], earlier: [{ outcome: 'void', parcel: 'ended' }] },
    ],
  ])('accepts an order %s', (_case, facts) => {
    expect(exchangeRefusalOf({ ...READY, ...facts })).toBeNull();
  });

  it.each<[ExchangeReason, string, Partial<ExchangeStanding>]>([
    ['not-delivered', 'still on its way', { order: { ...ORDER, status: 'Shipped', deliveredAt: null } }],
    [
      'not-delivered',
      'whose parcel arrived but whose status staff may still move',
      { order: { ...ORDER, status: 'Shipped' } },
    ],
    ['not-delivered', 'whose goods came back since', { order: { ...ORDER, returnedAt: AT } }],
    ['no-parcel', 'delivered by hand', { delivered: null }],
    ['carrier-unsupported', 'whose carrier does no exchange', { delivered: { canExchange: false } }],
    ['already-exchanged', 'with an exchange under way', { earlier: [{ outcome: 'pending', parcel: 'travelling' }] }],
    ['already-exchanged', 'exchanged before', { earlier: [{ outcome: 'delivered', parcel: 'travelling' }] }],
    ['in-progress', 'with a return open', { returns: [returned('open', 1)] }],
    [
      'in-progress',
      'whose cancelled exchange may still be delivered (R18)',
      { returns: [returned('void', 1)], earlier: [{ outcome: 'void', parcel: 'travelling' }] },
    ],
    [
      'parcel-unconfirmed',
      'whose cancelled exchange has a parcel the carrier never confirmed (R23)',
      { returns: [returned('void', 1)], earlier: [{ outcome: 'void', parcel: 'unconfirmed' }] },
    ],
    ['nothing-left', 'whose every unit came back', { returns: [returned('processed', 1), returned('processed', 1)] }],
  ])('refuses as %s an order %s', (reason, _case, facts) => {
    expect(exchangeRefusalOf({ ...READY, ...facts })).toBe(reason);
  });

  it('tells first what no waiting changes', () => {
    const facts = { delivered: { canExchange: false }, returns: [returned('open', 1)] };

    expect(exchangeRefusalOf({ ...READY, ...facts })).toBe('carrier-unsupported');
  });
});
