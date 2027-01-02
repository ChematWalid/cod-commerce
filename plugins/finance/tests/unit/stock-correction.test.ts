import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CorrectStockPurchaseService } from '../../application/wallets/correct-stock-purchase.service';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { correctionOf, type HeardMovement, purchaseOf } from '../../domain/wallets/stock-purchase';
import { CORRECTION, MOVEMENT } from '../fakes/stock-movement';
import { CALLER, walletWorld } from '../fakes/wallet-world';

const { scope } = CALLER;

describe('what a corrected stock entry changes in the ledger', () => {
  it('is the units that did not come, at the price of the entry', () => {
    expect(correctionOf(CORRECTION)).toEqual({
      ...{ movementId: '71', entryId: '61', entryRecordedAt: new Date(MOVEMENT.recordedAt), storeId: '5' },
      ...{ recordedAt: new Date('2027-01-02T09:00:00Z'), amount: 3_600 },
      item: { itemType: 'variant', itemId: '42', itemName: 'Kaftan', quantity: 9 },
    });
  });

  it('is money out when more units came', () => {
    const corrects = { ...CORRECTION.corrects, units: 2 };

    expect(correctionOf({ ...CORRECTION, corrects })).toMatchObject({ amount: -800, item: { quantity: 2 } });
  });

  it('is the same when a later count left the shelf alone', () => {
    expect(correctionOf({ ...CORRECTION, direction: 'none', quantity: 0 })).toEqual(correctionOf(CORRECTION));
  });

  it.each<[string, Partial<HeardMovement>]>([
    ['no entry is named', { corrects: null }],
    ['the goods were already paid', { corrects: { ...CORRECTION.corrects, isAlreadyPaid: true } }],
    ['the entry had no price', { unitCost: null }],
    ['the price of the entry was 0', { unitCost: 0 }],
  ])('is nothing when %s', (_case, change) => {
    expect(correctionOf({ ...CORRECTION, ...change })).toBeNull();
  });

  it('is never a purchase', () => {
    expect(purchaseOf(CORRECTION)).toBeNull();
    expect(purchaseOf({ ...CORRECTION, direction: 'in' })).toBeNull();
  });
});

function desk() {
  const world = walletWorld();
  const owned = { has: () => Promise.resolve(true) };
  const purchases = new PostStockPurchaseService({ ...world.ports, stores: owned, stockItems: owned });
  const corrections = new CorrectStockPurchaseService(world.ports);
  const buy = () => {
    const purchase = purchaseOf(MOVEMENT);
    if (purchase === null) throw new Error('not a purchase');
    return purchases.post(scope, purchase);
  };
  const correct = () => {
    const correction = correctionOf(CORRECTION);
    if (correction === null) throw new Error('not a correction');
    return corrections.post(scope, correction);
  };
  return { world, buy, correct };
}

describe('posting the correction of a purchase', () => {
  it('puts the difference in the wallet of the purchase, on its own day, in the group of the purchase', async () => {
    const { world, buy, correct } = desk();
    await buy();

    expect(await correct()).toBe('posted');

    const [purchase, correction] = world.entries;
    expect(world.entries).toHaveLength(2);
    expect(correction).toMatchObject({
      ...{ type: 'stock-purchase-correction', amount: 3_600, currency: 'DZD', storeId: '5' },
      ...{ walletId: purchase?.walletId, groupId: purchase?.id, occurredAt: new Date('2027-01-02T09:00:00Z') },
      item: { itemName: 'Kaftan', quantity: 9 },
    });
  });

  it('adds nothing when it is told again', async () => {
    const { world, buy, correct } = desk();
    await buy();
    await correct();

    expect(await correct()).toBe('repeated');

    expect(world.entries).toHaveLength(2);
  });

  it('fails while its purchase is not in the ledger', async () => {
    const { world, correct } = desk();

    await expect(correct()).rejects.toMatchObject({ code: 'finance.stock-purchase-not-posted' });

    expect(world.entries).toEqual([]);
  });

  it('fails on an archived wallet rather than take another one', async () => {
    const { world, buy, correct } = desk();
    await buy();
    const [wallet] = await world.ports.wallets.all(scope);
    await world.ports.wallets.change(scope, wallet?.id ?? '', { archivedAt: new Date(0) });
    world.add();

    await expect(correct()).rejects.toMatchObject({ code: C.WALLET_ARCHIVED });

    expect(world.entries).toHaveLength(1);
  });
});
