import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import type { StockItems } from '../../domain/ports/stock-items.port';
import type { Stores } from '../../domain/ports/stores.port';
import { purchaseOf } from '../../domain/wallets/stock-purchase';
import { MOVEMENT } from '../fakes/stock-movement';
import { CALLER, walletWorld } from '../fakes/wallet-world';

const { scope } = CALLER;

describe('what counts as a purchase', () => {
  it('is stock received on the shelf at a price', () => {
    expect(purchaseOf(MOVEMENT)).toEqual({
      ...{ movementId: '61', storeId: '5', recordedAt: new Date('2026-12-27T23:30:00Z'), cost: 4_000 },
      item: { itemType: 'variant', itemId: '42', itemName: 'Kaftan', quantity: 10 },
    });
  });

  it.each([
    ['without a price', { unitCost: null }],
    ['at a price of 0', { unitCost: 0 }],
    ['of no unit', { quantity: 0, direction: 'none' }],
    ['a first count of no unit that went in', { quantity: 0 }],
    ['a correction', { reason: 'correction' }],
    ['a stock count', { reason: 'stock_count' }],
    ['a price change', { reason: 'price_change', direction: 'none', quantity: 0 }],
    ['a reason nobody here knows', { reason: 'gift' }],
    ['received damaged', { bucket: 'damaged' }],
    ['received and out', { direction: 'out' }],
    ['the merchant already owned', { isAlreadyPaid: true }],
  ] as const)('is not stock %s', (_case, change) => {
    expect(purchaseOf({ ...MOVEMENT, ...change })).toBeNull();
  });
});

interface Owned {
  readonly ownStores: readonly string[];
  readonly ownItems: readonly string[];
}

function booking({ ownStores = [MOVEMENT.storeId], ownItems = [MOVEMENT.itemId] }: Partial<Owned> = {}) {
  const world = walletWorld();
  const stores: Stores = { has: (_scope, storeId) => Promise.resolve(ownStores.includes(storeId)) };
  const stockItems: StockItems = {
    has: (_scope, storeId, { itemId }) => Promise.resolve(ownStores.includes(storeId) && ownItems.includes(itemId)),
  };
  return { world, service: new PostStockPurchaseService({ ...world.ports, stores, stockItems }) };
}

describe('posting a purchase', () => {
  const purchased = (change: object = {}) => {
    const purchase = purchaseOf({ ...MOVEMENT, ...change });
    if (purchase === null) throw new Error('not a purchase');
    return purchase;
  };

  it('takes its cost out of the default wallet, made on first use, on the day of the movement', async () => {
    const { world, service } = booking();
    world.add();

    expect(await service.post(scope, purchased())).toBe('posted');

    const [entry] = world.entries;
    expect(world.entries).toHaveLength(1);
    expect(entry).toMatchObject({
      ...{ type: 'stock-purchase', amount: -4_000, currency: 'DZD', storeId: '5' },
      ...{ occurredAt: new Date('2026-12-27T23:30:00Z'), item: { itemName: 'Kaftan', quantity: 10 } },
    });
    expect(world.walletOf(entry?.walletId ?? '')).toMatchObject({ isDefault: true, name: null });
  });

  it('adds nothing when the movement is told again', async () => {
    const { world, service } = booking();
    await service.post(scope, purchased());

    expect(await service.post(scope, purchased())).toBe('repeated');
    expect(await service.post(scope, purchased({ movementId: '62' }))).toBe('posted');

    expect(world.entries).toHaveLength(2);
  });

  it("is refused for a store the business doesn't have", async () => {
    const { world, service } = booking({ ownStores: ['6'] });

    await expect(service.post(scope, purchased())).rejects.toMatchObject({ code: 'finance.store-not-found' });

    expect(world.entries).toEqual([]);
  });

  it("is refused for an item the business doesn't have in that store", async () => {
    const { world, service } = booking({ ownItems: ['43'] });

    await expect(service.post(scope, purchased())).rejects.toMatchObject({ code: 'finance.item-not-found' });

    expect(world.entries).toEqual([]);
  });

  it('fails instead of writing a cost that cannot be counted exactly', async () => {
    const { world, service } = booking();
    const tooMuch = purchased({ quantity: 2 ** 31 - 1, unitCost: 2 ** 31 - 1 });

    await expect(service.post(scope, tooMuch)).rejects.toMatchObject({
      code: C.INVALID_AMOUNT,
    });
    expect(world.entries).toEqual([]);
  });
});
