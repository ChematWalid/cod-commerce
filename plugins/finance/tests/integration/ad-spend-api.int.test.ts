import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldOrdersKit } from './held-orders-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(977);
const { a, b, store, made, entriesOf, recordAdSpend, correctAdSpend, setRate } = kit;
const { spendOf, productIn } = costsKit(kit);
const { placed } = heldOrdersKit(kit, 60_000);
const { refusedWithoutAWrite } = refusalsKit(kit);

const RATE_DAY = dayFromToday(-10);
const spent = (body: Readonly<Record<string, unknown>> = {}) => ({
  ...{ platform: 'meta', currency: 'USD', amount: 10_050, spentOn: dayFromToday(-5), ...body },
});

beforeAll(async () => {
  await store().asOwner(a());
  idOf(await setRate({ currency: 'USD', dzdPer100: 24_550, validFrom: RATE_DAY }));
});

describe('ad spend', () => {
  it('in dollars is shown in DZD at the rate of its day, and leaves a dollar wallet in cents', async () => {
    const walletId = await made({ currency: 'USD' });

    const id = idOf(await recordAdSpend(spent({ walletId })));

    expect(await spendOf(id)).toMatchObject({ amount: 10_050, dzd: 24_673, walletId });
    expect(await entriesOf(walletId)).toMatchObject([{ type: 'ad-spend', amount: '-10050', groupId: id }]);
  });

  it('keeps its worth when the rate changes from today on', async () => {
    const id = idOf(await recordAdSpend(spent()));

    idOf(await setRate({ currency: 'USD', dzdPer100: 30_000, validFrom: today() }));

    expect((await spendOf(id)).dzd).toBe(24_673);
  });

  it.each([10_050, 100])('of %d cents corrected to 0 is worth exactly 0 DZD', async (amount) => {
    const walletId = await made({ currency: 'USD' });
    const id = idOf(await recordAdSpend(spent({ amount, walletId })));

    const correctionId = idOf(await correctAdSpend(id, { amount: 0, note: 'refunded' }));

    expect(await spendOf(id)).toMatchObject({ bookedAmount: amount, amount: 0, dzd: 0 });
    expect((await entriesOf(walletId)).at(-1)).toMatchObject({
      ...{ type: 'ad-spend-correction', amount: String(amount), groupId: correctionId },
    });
  });

  it.each([
    ['a day in the future', { spentOn: dayFromToday(1) }, C.DATE_IN_FUTURE],
    ['a day 367 days back', { spentOn: dayFromToday(-367) }, C.AD_SPEND_TOO_OLD],
    ['a day of year 26', { spentOn: '0026-01-02' }, C.INVALID_INPUT],
    ['a day before the first rate', { spentOn: dayFromToday(-11) }, C.RATE_MISSING],
    ['a currency with no rate', { currency: 'EUR' }, C.RATE_MISSING],
    ['an ad and no product', { adId: 'ad-1' }, C.INVALID_INPUT],
    ['an unknown platform', { platform: 'billboards' }, C.INVALID_INPUT],
  ])('on %s is refused', async (_case, change, code) => {
    const answer = await refusedWithoutAWrite(() => recordAdSpend(spent(change)), 422);

    expect(answer.body).toMatchObject({ code });
  });

  it("names no product of another business, nor lists that product's ads", async () => {
    const theirs = await productIn(b(), b().stores[0]);
    await store().asOwner(a());

    const answers = [
      await refusedWithoutAWrite(() => recordAdSpend(spent({ storeId: a().stores[0].id, productId: theirs })), 404),
      await refusedWithoutAWrite(() => kit.adsOfProduct(theirs), 404),
    ];

    for (const { body } of answers) expect(body).toMatchObject({ code: C.PRODUCT_NOT_FOUND });
  });

  it('names an ad that brought an order of its product, in its business, and no other', async () => {
    const productId = await productIn(a(), a().stores[0]);
    for (const [business, adId] of [
      [a(), 'ad-a'],
      [b(), 'ad-b'],
    ] as const) {
      const orderId = await placed(business, { total: 1_000 });
      const attribution = JSON.stringify({ adId, utmCampaign: 'Winter' });
      await kit.sql('UPDATE cod_order SET attribution = $2 WHERE id = $1', [orderId, attribution]);
      await kit.sql('UPDATE cod_order_item SET "productId" = $2 WHERE "codOrderId" = $1', [orderId, productId]);
    }
    await store().asOwner(a());
    expect((await kit.adsOfProduct(productId)).body).toEqual({
      rows: [{ adId: 'ad-a', campaign: 'Winter' }],
      hasMore: false,
    });
    const ofProduct = (adId: string) => spent({ storeId: a().stores[0].id, productId, adId });

    const foreign = await refusedWithoutAWrite(() => recordAdSpend(ofProduct('ad-b')), 422);

    expect(foreign.body).toMatchObject({ code: C.AD_NOT_OF_PRODUCT });
    expect(await spendOf(idOf(await recordAdSpend(ofProduct('ad-a'))))).toMatchObject({ adId: 'ad-a', productId });
  });
});
