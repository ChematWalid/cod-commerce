import { correctedStockEntryTextOf, type LedgerPageView, type WalletsView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  FINANCE_STOCK_CORRECTION_CONSUMER,
  StockCorrectionConsumer,
} from '../../infrastructure/wallets/stock-correction.consumer';
import {
  FINANCE_STOCK_PURCHASE_CONSUMER,
  StockPurchaseConsumer,
} from '../../infrastructure/wallets/stock-purchase.consumer';
import { MOVEMENT } from '../fakes/stock-movement';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { type Merchant, stockEventsKit } from './stock-events-kit';

const kit = financeApiKit(1019);
const { sql } = kit;
const { newMerchant, twoMerchants, listenerOf, entriesIn } = stockEventsKit(kit);
const purchases = listenerOf(StockPurchaseConsumer, FINANCE_STOCK_PURCHASE_CONSUMER);
const corrections = listenerOf(StockCorrectionConsumer, FINANCE_STOCK_CORRECTION_CONSUMER);

const CORRECTED_AT = '2027-01-02T09:00:00.000Z';

const purchaseOf = (merchant: Merchant, change: object = {}) =>
  purchases.deliveryOf(merchant, { quantity: 100, unitCost: 400, ...change });
type Purchase = ReturnType<typeof purchaseOf>;

const correctionOf = (merchant: Merchant, { payload }: Purchase, units: number, change: object = {}) => {
  const { movementId, recordedAt, unitCost, isAlreadyPaid } = payload as typeof MOVEMENT;
  const shelf = { direction: units > 0 ? 'in' : 'out', quantity: Math.abs(units) };
  return corrections.deliveryOf(merchant, {
    ...{ reason: 'entry_corrected', unitCost, recordedAt: CORRECTED_AT, ...shelf },
    corrects: correctedStockEntryTextOf({ movementId, recordedAt, units, isAlreadyPaid }),
    ...change,
  });
};

async function bought(change: object = {}) {
  const merchant = await newMerchant();
  const purchase = purchaseOf(merchant, change);
  await purchases.hear(purchase);
  const correct = (units: number, other: object = {}) =>
    corrections.hear(correctionOf(merchant, purchase, units, other));
  return { merchant, purchase, correct };
}

const amountsIn = async (merchant: Merchant) => (await entriesIn(merchant)).map(({ amount }) => Number(amount));
const keysIn = ({ businessId }: Merchant) => sql('SELECT key FROM finance_key WHERE "businessId" = $1', [businessId]);

async function walletsOf({ business }: Merchant): Promise<WalletsView['wallets']> {
  await kit.store().asOwner(business);
  const answer = await kit.wallets();
  expect(answer.status, answer.text).toBe(200);
  return (answer.body as WalletsView).wallets;
}
const balanceOf = async (merchant: Merchant) => (await walletsOf(merchant)).find(({ isDefault }) => isDefault)?.balance;

async function ledgerOf({ business }: Merchant, query: Readonly<Record<string, string>> = {}): Promise<LedgerPageView> {
  await kit.store().asOwner(business);
  const answer = await kit.ledger(query);
  expect(answer.status, answer.text).toBe(200);
  return answer.body as LedgerPageView;
}

describe('a corrected stock entry', () => {
  it('puts the difference back in the wallet of its purchase, linked to it, on its own day', async () => {
    const { merchant, correct } = await bought();

    await correct(-90);

    const [purchase, correction] = await entriesIn(merchant);
    expect(purchase).toMatchObject({ type: 'stock-purchase', amount: '-40000', quantity: 100 });
    expect(correction).toMatchObject({
      ...{ type: 'stock-purchase-correction', amount: '36000', quantity: 90, itemName: 'Kaftan' },
      ...{ groupId: purchase?.id, walletId: purchase?.walletId, storeId: merchant.storeId, isDefault: true },
      occurredAt: new Date(CORRECTED_AT),
    });
    expect(await balanceOf(merchant)).toBe('-4000');
  });

  it('gives the same money back when a later count left the shelf alone', async () => {
    const { merchant, correct } = await bought();

    await correct(-90, { direction: 'none', quantity: 0 });

    expect((await entriesIn(merchant)).at(-1)).toMatchObject({ amount: '36000', quantity: 90 });
  });

  it('gives the same money back when units were sent since', async () => {
    const { merchant, correct } = await bought();
    const sent = purchaseOf(merchant, { reason: 'order_dispatched', direction: 'out', quantity: 4 });
    await purchases.hear(sent);
    await corrections.hear(sent);

    await correct(-90);

    expect(await amountsIn(merchant)).toEqual([-40_000, 36_000]);
  });

  it('takes more when more units came, also below zero', async () => {
    const { merchant, correct } = await bought();

    await correct(20);

    expect(await amountsIn(merchant)).toEqual([-40_000, -8_000]);
    expect(await balanceOf(merchant)).toBe('-48000');
  });

  it.each([
    ['as they were made', [-90, 2]],
    ['the other way round', [2, -90]],
  ])('can be corrected again, heard %s', async (_order, units) => {
    const { merchant, correct } = await bought();

    for (const one of units) await correct(one);

    expect(await amountsIn(merchant)).toEqual([-40_000, ...units.map((one) => -one * 400)]);
    expect(await balanceOf(merchant)).toBe('-4800');
  });

  it('of which no unit came costs nothing', async () => {
    const { merchant, correct } = await bought();

    await correct(-100);

    expect(await balanceOf(merchant)).toBe('0');
  });

  it('keeps the price of the entry when the price of the item changed in between', async () => {
    const { merchant, correct } = await bought();
    await sql('UPDATE inventory_item SET "unitCost" = 900 WHERE "variantId" = $1', [merchant.itemId]);

    await correct(-90);

    expect(await amountsIn(merchant)).toEqual([-40_000, 36_000]);
  });

  it('goes to the same wallet when it was renamed in between', async () => {
    const { merchant, correct } = await bought();
    await sql(`UPDATE wallet SET name = 'Drawer' WHERE "businessId" = $1`, [merchant.businessId]);

    await correct(-90);

    expect(new Set((await entriesIn(merchant)).map(({ walletId }) => walletId)).size).toBe(1);
    expect(await walletsOf(merchant)).toMatchObject([{ name: 'Drawer', balance: '-4000' }]);
  });
});

describe('the correction of a stock entry', () => {
  it('heard before its purchase writes nothing, and is posted once after it', async () => {
    const merchant = await newMerchant();
    const purchase = purchaseOf(merchant);
    const correction = correctionOf(merchant, purchase, -90);

    await expect(corrections.hear(correction)).rejects.toMatchObject({ code: 'finance.stock-purchase-not-posted' });
    expect([await entriesIn(merchant), await keysIn(merchant)]).toEqual([[], []]);
    await purchases.hear(purchase);
    await corrections.hear(correction);

    expect(await amountsIn(merchant)).toEqual([-40_000, 36_000]);
  });

  it('is one entry when it is told again, one after the other and at the same time', async () => {
    const { merchant, purchase } = await bought();
    const correction = correctionOf(merchant, purchase, -90);
    const first = await heldTransaction(kit, merchant.businessId, corrections.handling(correction));
    const second = corrections.hear(correction);
    await untilWaiting(kit);
    await first.commit();
    await second;
    await corrections.hear(correction);

    expect(await amountsIn(merchant)).toEqual([-40_000, 36_000]);
  });

  it.each([
    ['already paid', { isAlreadyPaid: true }],
    ['without a price', { unitCost: null }],
    ['at a price of 0', { unitCost: 0 }],
  ])('of goods %s changes no wallet and makes none', async (_case, change) => {
    const { merchant, correct } = await bought(change);

    await correct(-90);

    expect([await entriesIn(merchant), await keysIn(merchant)]).toEqual([[], []]);
    expect(await sql('SELECT id FROM wallet WHERE "businessId" = $1', [merchant.businessId])).toEqual([]);
  });

  it("that names another business's stock entry fails and writes nothing in either", async () => {
    const [a, b] = await twoMerchants();
    const theirs = purchaseOf(b);
    await purchases.hear(theirs);
    const before = [await kit.writtenIn(a.business), await kit.writtenIn(b.business)];

    await expect(corrections.hear(correctionOf(a, theirs, -90))).rejects.toMatchObject({
      code: 'finance.stock-purchase-not-posted',
    });

    expect([await kit.writtenIn(a.business), await kit.writtenIn(b.business)]).toEqual(before);
  });
});

describe('the ledger', () => {
  const purchasedAt = new Date(MOVEMENT.recordedAt).toISOString();

  it('tells on the correction alone when its purchase was made', async () => {
    const { merchant, correct } = await bought();
    await correct(-90);

    const { rows } = await ledgerOf(merchant);

    expect(rows.map(({ type, correctsPurchaseOf }) => [type, correctsPurchaseOf])).toEqual([
      ['stock-purchase-correction', purchasedAt],
      ['stock-purchase', undefined],
    ]);
    expect(rows[1]).not.toHaveProperty('correctsPurchaseOf');
  });

  it.each([
    ['is on the next page', { limit: '1' }],
    ['is filtered out', { types: 'stock-purchase-correction' }],
  ])('still tells it when the purchase %s', async (_case, query) => {
    const { merchant, correct } = await bought();
    await correct(-90);

    const { rows } = await ledgerOf(merchant, query);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'stock-purchase-correction', correctsPurchaseOf: purchasedAt });
  });
});
