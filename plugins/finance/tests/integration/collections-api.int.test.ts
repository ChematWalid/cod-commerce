import { randomUUID } from 'node:crypto';
import { type CollectionView, FINANCE_ERROR_CODES as C, TRACKING_ROUTES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { collectionsKit, refusalOf } from './collections-kit';
import { DELIVERED, RETURNED } from './held-orders-kit';

const kit = collectionsKit(950);
const {
  a,
  b,
  cashOf,
  chargesOf,
  collect,
  collected,
  coverageOf,
  entriesOf,
  fee,
  keyOf,
  listed,
  made,
  newCarrier,
  order,
  ordersOf,
  payoutStateOf,
  previewCollection,
  toldOf,
} = kit;

describe('recording what a carrier paid', () => {
  it('moves all it holds into the wallet, once, and tells it once', async () => {
    const carrier = await newCarrier();
    const ids = [await order(a(), carrier, 3_500), await order(a(), carrier, 1_500), await order(a(), carrier, 2_000)];
    await fee(a(), carrier, 200);
    const walletId = await made();
    const body = {
      ...{ deliveryAgentId: carrier, walletId, heldKey: await keyOf(carrier), note: 'at the desk' },
      idempotencyKey: randomUUID(),
    };

    const [first, again] = [await collect(body), await collect(body)];

    const collection = first.body as CollectionView;
    expect([first.status, again.body]).toEqual([201, first.body]);
    expect(collection).toMatchObject({
      ...{ carrierAccountId: carrier, walletId, coveredAmount: 7_000, charges: 200, expectedAmount: 6_800 },
      ...{ receivedAmount: 6_800, difference: 0, differences: [], differenceCategory: null, orderCount: 3 },
      ...{ isOpeningBalance: false, note: 'at the desk', undoneAt: null, startDate: '2026-12-10T10:00:00.000Z' },
    });
    expect(await Promise.all(ids.map(payoutStateOf))).toEqual(['withdrawn', 'withdrawn', 'withdrawn']);
    expect(await coverageOf(collection.id)).toEqual(
      [3_500, 1_500, 2_000].map((amount, at) => ({
        ...{ codOrderId: ids[at], amount: String(amount), endId: '1', isUnpaid: false, isStanding: true },
      })),
    );
    expect((await listed(walletId))?.balance).toBe('6800');
    expect(await entriesOf(walletId)).toMatchObject([
      { type: 'carrier-payout', amount: '6800', groupId: collection.id, note: 'at the desk' },
    ]);
    expect((await chargesOf(carrier)).open).toBe('0');
    expect(await toldOf(collection.id)).toEqual([
      {
        ...{ collectionId: collection.id, carrierAccountId: carrier, walletId, coveredAmount: 7_000, charges: 200 },
        ...{ expectedAmount: 6_800, receivedAmount: 6_800, difference: 0, differenceCategory: null, orderCount: 3 },
        ...{ isOpeningBalance: false, recordedAt: collection.createdAt },
      },
    ]);
    expect(await cashOf(carrier)).toMatchObject({
      ...{ held: '0', balance: '0', paidToday: '6800' },
      lastCollection: { id: collection.id, receivedAmount: 6_800 },
    });
  });

  it('works a payout out without saving anything', async () => {
    const carrier = await newCarrier();
    const [left] = [await order(a(), carrier, 2_000), await order(a(), carrier, 3_000)];
    await fee(a(), carrier, 200);
    const asked = { deliveryAgentId: carrier, heldKey: await keyOf(carrier), leaveOutOrderIds: [left], amount: 2_500 };

    const answer = await previewCollection(asked);

    expect([answer.status, answer.body]).toEqual([
      200,
      {
        ...{ orderCount: 1, coveredAmount: 3_000, charges: 200, expectedAmount: 2_800, receivedAmount: 2_500 },
        ...{ difference: -300, unpaidAmount: 0, unexplained: -300 },
      },
    ]);
    expect(await payoutStateOf(left)).toBeNull();
    expect(await cashOf(carrier)).toMatchObject({ held: '5000', openCharges: '200', lastCollection: null });
  });

  it('leaves an order out, also with ids that are not held or not ours', async () => {
    const carrier = await newCarrier();
    const theirs = await order(b(), await kit.makeCarrier(b().businessId), 2_000);
    const [left, taken] = [await order(a(), carrier, 2_000), await order(a(), carrier, 3_000)];

    const { coveredAmount } = await collected(carrier, { leaveOutOrderIds: [left, theirs, '9007199254740881'] });

    expect(coveredAmount).toBe(3_000);
    expect(await Promise.all([left, taken, theirs].map(payoutStateOf))).toEqual([null, 'paid', null]);
    expect((await ordersOf(carrier)).rows.map(({ id }) => id)).toEqual([left]);
  });

  it('keeps every reason of a short payment, and which parcels were not paid', async () => {
    const carrier = await newCarrier();
    const [missing] = [await order(a(), carrier, 2_000), await order(a(), carrier, 5_000)];

    const { id, ...collection } = await collected(carrier, {
      amount: 3_850,
      differences: [
        { category: 'missing-parcels', amount: -2_000, orderIds: [missing] },
        { category: 'delivery-fees', amount: -1_150 },
      ],
    });

    expect(collection).toMatchObject({ difference: -3_150, differenceCategory: 'mixed' });
    expect(collection.differences).toHaveLength(2);
    expect((await coverageOf(id)).map(({ isUnpaid }) => isUnpaid)).toEqual([true, false]);
  });

  it('takes money with no order held, and what the carrier owes', async () => {
    const [before, owing] = [await newCarrier(), await newCarrier()];
    await fee(a(), owing, -350);

    const extra = { amount: 900, differences: [{ category: 'before-tracking', amount: 900 }] };

    expect(await collected(before, extra)).toMatchObject({ orderCount: 0, differenceCategory: 'before-tracking' });
    expect(await collected(owing)).toMatchObject({ orderCount: 0, charges: -350, receivedAmount: 350 });
  });

  it('collects a partly accepted order at what was accepted, from an account deleted since', async () => {
    const carrier = await newCarrier({ isDeleted: true });
    await order(
      a(),
      carrier,
      5_000,
      `${DELIVERED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500`,
    );

    expect(await cashOf(carrier)).toMatchObject({ isDeleted: true, held: '2500' });
    expect(await collected(carrier)).toMatchObject({ receivedAmount: 2_500, difference: 0 });
  });

  it('covers what a returned parcel brought, less its fee, like any other cash', async () => {
    const carrier = await newCarrier();
    const id = await order(
      a(),
      carrier,
      4_000,
      `${RETURNED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`,
    );
    await fee(a(), carrier, 200);

    expect(await collected(carrier, { walletId: await made() })).toMatchObject({ receivedAmount: 300, orderCount: 1 });
    expect(await payoutStateOf(id)).toBe('withdrawn');
  });

  it('answers the new figures and writes nothing when the cash changed since it was read', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 2_000);
    const heldKey = await keyOf(carrier);
    await kit.sql(`UPDATE cod_order SET "payoutState" = 'paid' WHERE id = $1`, [id]);
    await order(a(), carrier, 2_000);
    const written = await kit.writtenIn(a());

    const refused = await collect({ deliveryAgentId: carrier, walletId: null, heldKey });

    expect(refusalOf(refused)).toEqual([409, C.HELD_CHANGED]);
    expect(refused.body).toMatchObject({
      held: { held: '2000', orderCount: 1, openCharges: '0', heldKey: await keyOf(carrier) },
    });
    expect(await kit.writtenIn(a())).toEqual(written);
  });

  it('names every order whose end is not known, writes nothing, and takes the rest once they are left out', async () => {
    const carrier = await newCarrier();
    const WITHOUT_END = DELIVERED.replace('"endId" = 1', '"endId" = NULL');
    const unknown = [await order(a(), carrier, 1_000, WITHOUT_END), await order(a(), carrier, 900, WITHOUT_END)];
    await order(a(), carrier, 2_000);
    const payout = { deliveryAgentId: carrier, walletId: null, heldKey: await keyOf(carrier) };
    const written = await kit.writtenIn(a());

    const refused = await collect(payout);

    expect(refusalOf(refused)).toEqual([409, C.PARCEL_END_UNKNOWN]);
    expect((refused.body as { orders: { id: string }[] }).orders.map(({ id }) => id)).toEqual(unknown);
    expect(await kit.writtenIn(a())).toEqual(written);
    expect(await collected(carrier, { leaveOutOrderIds: unknown })).toMatchObject({ coveredAmount: 2_000 });
  });

  it.each([
    ['ended at another time', `"deliveredAt" = '2026-11-20T10:00:00Z'`],
    ['was corrected', `"deliveredAt" = NULL, status = 'Shipped'`],
  ])('is refused when an order %s since it was read', async (_case, change) => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 2_000);
    const heldKey = await keyOf(carrier);
    await kit.sql(`UPDATE cod_order SET ${change} WHERE id = $1`, [id]);

    expect(refusalOf(await collect({ deliveryAgentId: carrier, walletId: null, heldKey }))).toEqual([
      ...[409, C.HELD_CHANGED],
    ]);
  });

  it('still saves when only the id of an end was filled in since', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 2_000, DELIVERED.replace('"endId" = 1', '"endId" = NULL'));
    const heldKey = await keyOf(carrier);
    await kit.sql('UPDATE cod_order SET "endId" = 1 WHERE id = $1', [id]);

    expect(await collected(carrier, { heldKey })).toMatchObject({ coveredAmount: 2_000 });
  });

  it('refuses what does not add up, a wallet in dollars and unknown rows, and writes nothing', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000);
    await fee(a(), carrier, 200);
    const dollars = await made({ currency: 'USD' });
    const named = { deliveryAgentId: carrier, walletId: null, heldKey: await keyOf(carrier) };
    const written = await kit.writtenIn(a());

    const refused = [
      await collect({ ...named, amount: 1_000 }),
      await collect({ ...named, charges: 201 }),
      await collect({ ...named, charges: -1 }),
      await collect({ ...named, differences: [{ category: 'tips', amount: -1 }] }),
      await collect({ ...named, walletId: dollars }),
      await collect({ ...named, walletId: '9007199254740881' }),
      await collect({ ...named, deliveryAgentId: '9007199254740881' }),
    ];

    expect(refused.map(refusalOf)).toEqual([
      [422, C.DIFFERENCE_UNEXPLAINED],
      [422, C.CHARGES_OUT_OF_RANGE],
      [422, C.CHARGES_OUT_OF_RANGE],
      [422, C.INVALID_INPUT],
      [422, C.CURRENCY_MISMATCH],
      [404, C.WALLET_NOT_FOUND],
      [404, C.CARRIER_NOT_FOUND],
    ]);
    expect(await kit.writtenIn(a())).toEqual(written);
  });

  it('is followed by the payment filters of the tracking page', async () => {
    const [paid, withdrawn, held] = [await newCarrier(), await newCarrier(), await newCarrier()];
    const tracked = `${DELIVERED}, "trackingStatus" = 'delivered'`;
    const ids = [
      await order(a(), paid, 1_000, tracked),
      await order(a(), withdrawn, 1_000, tracked),
      await order(a(), held, 1_000, tracked),
    ];
    await collected(paid);
    await collected(withdrawn, { walletId: await made() });

    const shown = async (payout: string) => {
      const query = `payout=${payout}&carrier=${[paid, withdrawn, held].join()}`;
      const { body } = await kit.store().rest('GET', `${TRACKING_ROUTES.list}?${query}`);
      return (body as { items: { id: string; payoutState: string }[] }).items.map((row) => [row.id, row.payoutState]);
    };

    expect([await shown('paid'), await shown('withdrawn'), await shown('awaiting')]).toEqual([
      [[ids[0], 'paid']],
      [[ids[1], 'withdrawn']],
      [[ids[2], 'awaiting']],
    ]);
  });
});

describe('a carrier that holds thousands of orders', () => {
  it('is collected within one request', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 1_000);
    const names = await kit.sql<{ name: string }>(
      `SELECT quote_ident(column_name) AS name FROM information_schema.columns
         WHERE table_name = 'cod_order' AND column_name NOT IN ('id', 'orderId', 'orderNumber', 'quoteHash')`,
    );
    const columns = names.map(({ name }) => name).join(', ');
    await kit.sql(
      `INSERT INTO cod_order (id, "orderId", ${columns})
         SELECT 300000000 + n, 300000000 + n, ${columns} FROM cod_order, generate_series(1, 4999) n WHERE id = $1`,
      [id],
    );

    const heldKey = await keyOf(carrier);
    const start = performance.now();
    const collection = await collected(carrier, { heldKey });
    process.stdout.write(`5000 held orders collected in ${String(Math.round(performance.now() - start))} ms\n`);

    expect(collection).toMatchObject({ orderCount: 5_000, receivedAmount: 5_000_000 });
    expect(await coverageOf(collection.id)).toHaveLength(5_000);
    expect(await cashOf(carrier)).toMatchObject({ held: '0' });
  });
});
