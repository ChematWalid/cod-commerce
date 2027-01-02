import type { CarrierCashSummaryView, HeldOrdersView, ProfitLineKey } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { lostParcelsKit } from '../../../finance/tests/integration/compensations-kit';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { endedParcelsKit } from '../../../finance/tests/integration/ended-parcels-kit';
import { ON_THE_WAY } from '../../../finance/tests/integration/held-orders-kit';
import { refundsKit } from '../../../finance/tests/integration/refunds-kit';
import { salariesKit } from '../../../finance/tests/integration/salaries-kit';
import { AROUND_NOW, groupIn, profitKit, TODAY } from './profit-kit';
import { viewsHttpKit } from './views-http-kit';

const kit = profitKit(1012);
const { a, cameBack, madeProduct, report, sentOf, sold, sql, store } = kit;
const { hearReturn, hearCorrection, parcelOf } = endedParcelsKit(kit);
const { compensationWith } = lostParcelsKit(kit);
const { dueWith } = refundsKit(kit);
const { add, productIn } = costsKit(kit);
const { employee, paid } = salariesKit(kit);

type Lines = Readonly<Partial<Record<ProfitLineKey, number>>>;
const PER_ORDER = { expenses: -50 } as const;
const BY_HAND: readonly (readonly [string, ...Lines[]])[] = [
  ['ordinary, 2 units of 700', { goods: 3_000, 'delivery-charged': 500, 'goods-cost': -1_400 }, PER_ORDER],
  ['a pack of 1 of 700 and 2 of 300', { goods: 4_000, 'delivery-charged': 500, 'goods-cost': -1_300 }, PER_ORDER],
  ['exchanged later', { goods: 3_000, 'delivery-charged': 500, 'goods-cost': -700 }, PER_ORDER],
  ['its unit is back on the shelf, and 500 with the buyer', { 'goods-cost': 700, refunds: -500 }],
  ['its exchange, 2 500 on a credit of 3 000', { 'goods-cost': -300 }, PER_ORDER],
  ['2 of 5 units kept, 2 500 paid', { goods: 2_000, 'delivery-charged': 500, 'goods-cost': -1_400 }, PER_ORDER],
  ['an exchange with 2 of 4 kept, 2 500 on a credit of 1 000', { goods: 1_000, 'delivery-charged': 500 }, PER_ORDER],
  ['the 2 units of 700 it kept', { 'goods-cost': -1_400 }],
  ['never paid by its carrier', { goods: 3_000, 'delivery-charged': 500, 'goods-cost': -700 }, PER_ORDER],
  ['what that carrier never paid', { 'unpaid-cash': -3_500 }],
  ['paid out as delivered, then corrected: on its way again', {}],
  ['came back by mistake', { 'return-fees': -200 }, { 'return-fees': 200 }],
  ['came back', { 'return-fees': -200 }],
  ['lost, a unit of 700, 1 500 received for it', { 'goods-lost': -700, compensation: 1_500 }],
  ['delivered after the payout', { goods: 1_000, 'delivery-charged': 500, 'goods-cost': -300 }, PER_ORDER],
  ['kept by the carrier from its payout', { 'carrier-delivery-fees': -1_001, 'unpaid-cash': -40 }],
  ['the rent and a salary', { expenses: -20_000 }, { expenses: -30_000 }],
  ['100.50 USD of ads at 245.50, 24 672.775 DZD', { 'ad-spend': -24_673 }],
];
const ENTRIES = BY_HAND.flatMap(([, ...lines]) => lines.flatMap((line) => Object.entries(line)));
const LINES = ENTRIES.reduce<Record<string, number>>(
  (sums, [line, amount]) => ({ ...sums, [line]: (sums[line] ?? 0) + amount }),
  {},
);
const NET_BY_HAND = -65_814;
const COST_OF_GOODS = 7_500;
const COSTS_NO_WALLET_PAID = 8 * 50;
const ADS_IN_DINARS = -24_673;
const PUT_IN = 100_000;
const HELD_BEFORE_THE_PAYOUT = 22_500;
const RECEIVED = HELD_BEFORE_THE_PAYOUT - 200 - 3_500 - 1_001 - 40;
const IN_DINARS = PUT_IN + RECEIVED - 500 + 1_500 - 20_000 - 30_000;
const [STILL_HELD, OWED_BACK] = [1_500, 3_500];

const END_OF_SOLD = '1';

const now = (): string => new Date().toISOString();
const made = ({ status, text }: StoreRestAnswer): void => {
  expect(status, text).toBe(201);
};

async function soldBy(carrierId: string) {
  const delivered = (more = '') =>
    `status = 'Delivered', "deliveredAt" = '${now()}', "endId" = ${END_OF_SOLD}, "carrierAccountId" = ${carrierId}${more}`;
  const ended = (column: string) => `status = 'Returned', "${column}" = '${now()}', "carrierAccountId" = ${carrierId}`;
  const accepted = async (orderId: string, units: number): Promise<void> => {
    await sql('UPDATE cod_order_item SET "acceptedQuantity" = $2 WHERE "codOrderId" = $1', [orderId, units]);
  };
  const one = { units: 1, unitCost: 700 };

  const first = await sold({ goods: 3_000, units: 2, unitCost: 700, set: delivered() });
  const pack = await sold({ goods: 4_000, units: 1, unitCost: 700, set: delivered() });
  await packed(pack);
  const exchanged = await sold({ goods: 3_000, ...one, set: delivered() });
  const replaces = (orderId: string, credit: number) =>
    `, "exchangeOfOrderId" = ${orderId}, "exchangeCredit" = ${String(credit)}`;
  const replacement = { goods: 2_000, units: 1, unitCost: 300, set: delivered(replaces(exchanged, 3_000)) };
  const exchangeOrderId = await sold(replacement);
  await cameBack(exchanged, { kind: 'exchange', exchangeOrderId, at: now(), restocked: 1 });
  const inPart = ', "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500';
  await accepted(await sold({ goods: 5_000, units: 5, unitCost: 700, set: delivered(inPart) }), 2);
  const otherExchange = delivered(`${inPart}${replaces(first, 1_000)}`);
  await accepted(await sold({ goods: 4_000, units: 4, unitCost: 700, set: otherExchange }), 2);
  const unpaid = await sold({ goods: 3_000, ...one, set: delivered() });
  const notDelivered = await sold({ goods: 3_000, ...one, set: delivered() });
  const notBack = await sold({ goods: 3_000, ...one, set: ON_THE_WAY });
  const back = await sold({ goods: 3_000, ...one, set: ended('returnedAt') });
  const lost = await sold({ goods: 3_000, ...one, set: ended('lostAt') });
  await parcelOf(a(), lost, carrierId);
  const later = () => sold({ goods: 1_000, units: 1, unitCost: 300, set: delivered() });
  return { exchanged, unpaid, notDelivered, notBack, back, lost, later };
}

async function packed(orderId: string): Promise<void> {
  const second = await madeProduct('The second thing of the pack');
  await sentOf(orderId, second, 2, 300);
  await sql(
    `INSERT INTO cod_order_item_component (id, "businessId", "storeId", "itemId", "productId", "variantId", quantity,
         "listPrice", "shareTotal")
       SELECT part.id, item."businessId", item."storeId", item.id, 4, part.variant, part.quantity, 2000, 2000
       FROM cod_order_item item
       CROSS JOIN LATERAL (VALUES ($2::bigint, item."variantId", 1), ($3::bigint, $4::int, 2))
         AS part (id, variant, quantity)
       WHERE item."codOrderId" = $1`,
    [orderId, kit.newId(), kit.newId(), second],
  );
}

async function collectedFrom(carrierId: string, walletId: string, unpaidOrderId: string): Promise<void> {
  const { heldKey, amount } = (await kit.heldOrders(carrierId)).body as HeldOrdersView;
  expect(amount).toBe(String(HELD_BEFORE_THE_PAYOUT));
  const differences = [
    { category: 'missing-parcels', amount: -3_500, orderIds: [unpaidOrderId] },
    { category: 'delivery-fees', amount: -1_001 },
    { category: 'other', amount: -40 },
  ];
  const note = '40 kept by the carrier without a reason';
  made(await kit.collect({ deliveryAgentId: carrierId, walletId, heldKey, amount: RECEIVED, differences, note }));
}

beforeAll(async () => {
  await store().asOwner(a());
  const carrierId = await kit.makeCarrier(a().businessId);
  const walletId = await kit.holding(PUT_IN);
  const dollars = await kit.made({ name: 'Ads', currency: 'USD' });
  await add({ schedule: 'per-order', category: 'packaging', name: 'Tape', amount: 50 });
  const orders = await soldBy(carrierId);

  await hearReturn(a(), await parcelOf(a(), orders.back, carrierId), kit.newId(), { at: now() });
  const [parcel, endId] = [await parcelOf(a(), orders.notBack, carrierId), kit.newId()];
  await hearReturn(a(), parcel, endId, { at: now() });
  await hearCorrection(a(), parcel, endId, 'returned');
  await collectedFrom(carrierId, walletId, orders.unpaid);
  const wronglyPaid = await parcelOf(a(), orders.notDelivered, carrierId);
  await sql(`UPDATE cod_order SET ${ON_THE_WAY} WHERE id = $1`, [orders.notDelivered]);
  await hearCorrection(a(), wronglyPaid, END_OF_SOLD, 'delivered');
  await orders.later();

  const byHand = { kind: 'payment', walletId, method: 'cash', occurredAt: now() };
  const refundId = await dueWith(a(), [{ kind: 'proposal', amount: 500 }], new Date(), orders.exchanged);
  made(await kit.enter(refundId, { ...byHand, amount: 500 }));
  const owed = [{ kind: 'amount', amount: 1_500 }] as const;
  const compensationId = await compensationWith(a(), carrierId, owed, { codOrderId: orders.lost });
  made(await kit.enterCompensation(compensationId, { ...byHand, amount: 1_500 }));

  await add({ schedule: 'monthly', amount: 20_000, walletId });
  await paid(await employee(a(), 30_000));
  made(await kit.setRate({ currency: 'USD', dzdPer100: 24_550, validFrom: TODAY }));
  const spend = { platform: 'meta', currency: 'USD', amount: 10_050, spentOn: TODAY, walletId: dollars };
  made(await kit.recordAdSpend(spend));
}, 120_000);

it('is the profit worked out by hand, line by line', async () => {
  const { groups, netProfit, series } = await report(AROUND_NOW);

  const parts = groups.flatMap((group) => group.parts).filter(({ amount }) => amount !== 0);
  expect(Object.fromEntries(parts.map(({ line, amount }) => [line, amount]))).toEqual(LINES);
  expect(netProfit.amount).toBe(NET_BY_HAND);
  expect(series.reduce((sum, { net }) => sum + net, 0)).toBe(NET_BY_HAND);
});

it('is what the wallets and the carriers gained, less the goods used up and the costs no wallet paid', async () => {
  const [moved] = await sql<{ dinars: string; cents: string }>(
    `SELECT SUM(amount) FILTER (WHERE currency = 'DZD') AS dinars, SUM(amount) FILTER (WHERE currency = 'USD') AS cents
       FROM wallet_transaction WHERE "businessId" = $1`,
    [a().businessId],
  );
  const { carriers } = (await kit.cashSummary()).body as CarrierCashSummaryView;
  const held = carriers.reduce((sum, { balance }) => sum + Number(balance), 0);
  const { netProfit } = await report(AROUND_NOW);

  expect([moved?.dinars, moved?.cents, held]).toEqual([String(IN_DINARS), '-10050', STILL_HELD - OWED_BACK]);
  const gained = Number(moved?.dinars) - PUT_IN + ADS_IN_DINARS + held;
  expect(gained).toBe(netProfit.amount + COST_OF_GOODS + COSTS_NO_WALLET_PAID);
});

describe('the same profit by product, wilaya and ad', () => {
  const views = viewsHttpKit(kit);
  const [SHIRT, SHOES, PACK, BAG] = [0, 1, 2, 3];
  const PRODUCT_OF_ORDER = [SHIRT, PACK, SHIRT, SHOES, SHIRT, SHOES, BAG, SHIRT, BAG, BAG, BAG, BAG];
  const ORANIAN = [3, 8, 10];
  const FROM_AN_AD = [0, 2];
  const NO_PRODUCT = -40 - 20_000 - 30_000 + ADS_IN_DINARS;
  const SHIRTS = { first: 1_850 - 1_000, exchanged: 2_750 - 2_500, inPart: 850 };
  const PROFITS = [1_950, 2_999, 2_950, 1_000];
  const COLLECTED = [3_000 + 3_000 + 2_000 - 2_500 - 1_000, 2_000 + 1_000 + 1_000, 4_000, 3_000 + 1_000];
  const DELIVERY_PAID_BY_CREDIT = 500;
  const products: string[] = [];

  const sumOf = (amounts: readonly (number | undefined)[]): number =>
    amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);

  beforeAll(async () => {
    for (let made = 0; made < 4; made += 1) products.push(await productIn(a(), a().stores[0]));
    const orders = await sql<{ id: string }>('SELECT id::text FROM cod_order WHERE "businessId" = $1 ORDER BY id', [
      a().businessId,
    ]);
    for (const [index, { id }] of orders.entries()) {
      const productId = products[PRODUCT_OF_ORDER[index] ?? SHIRT];
      await sql('UPDATE cod_order_item SET "productId" = $2 WHERE "codOrderId" = $1', [id, productId]);
      await sql('UPDATE cod_order SET "wilayaCode" = $2, attribution = $3 WHERE id = $1', [
        ...[id, ORANIAN.includes(index) ? '31' : '16'],
        FROM_AN_AD.includes(index) ? { adId: 'ad-1', utmCampaign: 'Winter' } : null,
      ]);
    }
    await plannedReturn(orders[0]?.id, orders[5]?.id);
    await sql(`UPDATE finance_due SET "codOrderId" = $1, "returnId" = NULL WHERE kind = 'buyer-refund'`, [
      orders[3]?.id,
    ]);
  });

  async function plannedReturn(originalId: string | undefined, exchangeId: string | undefined): Promise<void> {
    const returnId = kit.newId();
    await sql(
      `INSERT INTO return_record (id, "businessId", "storeId", "codOrderId", "exchangeOrderId", kind, state, "openedAt",
           "createdAt")
         SELECT $2, "businessId", "storeId", id, $3, 'exchange', 'open', now(), now() FROM cod_order WHERE id = $1`,
      [originalId, returnId, exchangeId],
    );
    await sql(
      `INSERT INTO return_record_item (id, "businessId", "storeId", "returnId", "itemId", "variantId", quantity)
         SELECT $2, "businessId", "storeId", $2, id, "variantId", 1 FROM cod_order_item WHERE "codOrderId" = $1`,
      [originalId, returnId],
    );
  }

  it('is that of each product by hand, and with what no product carries the net profit', async () => {
    const { rows, tiedToNoProduct } = await views.products({ ...AROUND_NOW, sort: 'profit' });

    expect(products.map((id) => rows.find(({ productId }) => productId === id)?.profit)).toEqual(PROFITS);
    expect(tiedToNoProduct).toMatchObject({ profit: NO_PRODUCT, incomplete: false });
    expect(sumOf(rows.map(({ profit }) => profit)) + NO_PRODUCT).toBe(NET_BY_HAND);
  });

  it('stays the net profit when the shared costs are spread', async () => {
    const { rows, tiedToNoProduct } = await views.products({ ...AROUND_NOW, spread: 'true' });

    expect(tiedToNoProduct.profit).toBe(0);
    expect(sumOf(rows.map(({ profit }) => profit))).toBe(NET_BY_HAND);
  });

  it.each(['the business', 'its store', 'the shared costs spread'])(
    'collects what the report does, the delivery that credit paid in the row of no product: %s',
    async (what) => {
      const range = { ...AROUND_NOW, ...(what === 'its store' && { storeId: a().stores[0].id }) };
      const spread = String(what === 'the shared costs spread');
      const { rows, tiedToNoProduct } = await views.products({ ...range, spread });

      expect(products.map((id) => rows.find(({ productId }) => productId === id)?.collected)).toEqual(COLLECTED);
      expect(tiedToNoProduct.collected).toBe(DELIVERY_PAID_BY_CREDIT);
      expect(groupIn(await report(range), 'collected')?.amount).toBe(sumOf(COLLECTED) + DELIVERY_PAID_BY_CREDIT);
    },
  );

  it('is that of each wilaya and each ad of a product', async () => {
    const [shirt = '', shoes = ''] = products;
    const ofShoes = await views.wilayas(shoes, { ...AROUND_NOW, sort: 'profit' });
    const { rows, breakEven, withoutOrder } = await views.ads(shirt, AROUND_NOW);

    expect(ofShoes.rows.map(({ wilayaCode, profitBeforeAds }) => [wilayaCode, profitBeforeAds])).toEqual([
      ['31', 2_150],
      ['16', 849],
    ]);
    expect(rows).toMatchObject([
      { adId: 'ad-1', campaign: 'Winter', orders: 2, adCost: null, profitAfterAds: SHIRTS.first + SHIRTS.exchanged },
      { adId: null, campaign: null, orders: 2, adCost: null, profitAfterAds: SHIRTS.inPart },
    ]);
    expect([breakEven, withoutOrder]).toEqual([Math.floor(1_950 / 4), { profit: 0, incomplete: false }]);
  });
});
