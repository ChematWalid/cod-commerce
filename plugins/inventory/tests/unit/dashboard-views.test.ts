import { type StockEntryView, vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { authorOf, changeOf, signOf } from '../../dashboard/model/entry-view';
import { flagOf, isOpen, showsPrices, storesHolding, sumsOf, withToggled } from '../../dashboard/model/stock-view';

const entry = (change: Partial<StockEntryView>): StockEntryView => ({
  ...{ id: '1', recordedAt: '2026-12-28T15:28:51.144Z', storeId: '3', productId: '4', variantId: '5' },
  ...{ itemName: 'Cap', itemSku: '', kind: 'units', reason: 'received', bucket: 'shelf', direction: 'in' },
  ...{ quantity: 4, note: null, member: null, order: null },
  ...change,
});

describe('a movement in words', () => {
  it('shows units with their sign', () => {
    expect(changeOf(entry({}))).toEqual({ kind: 'units', quantity: 4 });
    expect([signOf(entry({})), signOf(entry({ direction: 'out' }))]).toEqual(['+', '−']);
  });

  it.each([
    ['counted-since', 'inventory.entry-counted-since'],
    ['counted-none', 'inventory.entry-counted-none'],
  ] as const)('never reads as units that moved: %s', (kind, id) => {
    expect(changeOf(entry({ kind, quantity: null, direction: 'none' }))).toEqual({ kind: 'words', words: { id } });
  });

  it('shows a price only to a member who gets it', () => {
    const priced = entry({ kind: 'price', quantity: null, price: 1100, previousPrice: 900 });
    const hidden = entry({ kind: 'price', quantity: null });

    expect(changeOf(priced)).toEqual({ kind: 'price', from: 900, to: 1100 });
    expect(changeOf({ ...priced, previousPrice: null })).toEqual({ kind: 'price', from: null, to: 1100 });
    expect(changeOf(hidden)).toEqual({ kind: 'words', words: { id: 'inventory.entry-price-changed' } });
  });

  it('says who did it, or that nobody did', () => {
    expect(authorOf({ member: { id: '1', name: 'Amina' } })).toBe('Amina');
    expect(authorOf({ member: { id: '1', name: null } })).toEqual({ id: 'inventory.by-former-member' });
    expect(authorOf({ member: null })).toEqual({ id: 'inventory.by-system' });
  });
});

describe('the stock list', () => {
  const size = (onHand: number, price?: number) => ({
    ...{ id: '1', variantId: '1', name: 'M', sku: '', isLow: false, isOut: false },
    ...{ onHand, sellable: onHand - 1, atCarrier: 2, damaged: 3, price },
  });

  it('flags only what needs a look, and sold out before low', () => {
    expect([
      flagOf({ isOut: true, isLow: true }),
      flagOf({ isOut: false, isLow: true }),
      flagOf({ isOut: false, isLow: false }),
    ]).toEqual(['out', 'low', null]);
  });

  it('adds up the sizes of a product', () => {
    expect(sumsOf({ variants: [size(5), size(1)] })).toEqual({ onHand: 6, sellable: 4, atCarrier: 4, damaged: 6 });
  });

  it('has prices only when the server sends them', () => {
    const product = { storeId: '1', productId: '1', title: 'Shirt' };

    expect(showsPrices([{ ...product, variants: [size(1)] }])).toBe(false);
    expect(showsPrices([{ ...product, variants: [size(1), size(1, 900)] }])).toBe(true);
  });

  it('opens and closes one product against what the rest do', () => {
    const closed = { byDefault: false, toggled: new Set<string>() };
    const one = withToggled(closed, '7');

    expect([isOpen(closed, '7'), isOpen(one, '7'), isOpen(withToggled(one, '7'), '7')]).toEqual([false, true, false]);
    expect(isOpen({ ...one, byDefault: true }, '7')).toBe(false);
  });

  it('covers only the stores where the member may see stock', () => {
    const stores = [
      { id: '1', name: 'A', channelId: '11' },
      { id: '2', name: 'B', channelId: '12' },
    ];
    const channels = [
      { id: '11', permissions: [vendurePermissionName('inventory.stock.view')] },
      { id: '12', permissions: [vendurePermissionName('orders.view')] },
    ];

    expect(storesHolding('inventory.stock.view', stores, channels).map(({ id }) => id)).toEqual(['1']);
  });
});
