import { PERMISSION_CATALOG } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { codeOf, missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(898);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;
const reads = stockReadsKit(dispatching);

type Query = Readonly<Record<string, string>>;

describe('the list of missing units', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const rowsOf = async (variantId: string, query?: Query) =>
    (await reads.missing({ limit: '100', ...query })).items.filter((item) => item.variantId === variantId);
  const totalOf = async (accountId: string | null, query?: Query) =>
    (await reads.missing(query)).totals.find(({ carrierAccount }) => (carrierAccount?.id ?? null) === accountId);
  const accountOf = async (parcelId: string): Promise<{ id: string; name: string }> => {
    const [account] = await kit.sql<{ id: string; name: string }>(
      `SELECT account.id::text AS id, account.name FROM parcel JOIN carrier_account account
         ON account.id = parcel."carrierAccountId" WHERE parcel.id = $1`,
      [parcelId],
    );
    if (account === undefined) throw new Error('the parcel has no account');
    return account;
  };

  it('says whose they are, since when, and what they are worth at the price they left at', async () => {
    const { id, variantId, itemId, order, parcelId, returnId } = await kit.missingAfter('Two of three');
    await stock.edit(itemId, { price: 1_500 });
    const carrierAccount = await accountOf(parcelId);
    const [heard] = await kit.sql<{ processedAt: Date }>('SELECT "processedAt" FROM return_record WHERE id = $1', [
      returnId,
    ]);

    const [row, ...others] = await rowsOf(variantId);

    expect(others).toEqual([]);
    expect(row).toMatchObject({
      ...{ id, storeId: order.storeId, title: 'Two of three', units: 2, value: '1800', carrierAccount },
      since: heard?.processedAt.toISOString(),
      order: { id: order.codOrderId, returnId, parcelId },
    });
  });

  it('totals the units of each account, whichever account the rows are of', async () => {
    const { variantId, parcelId } = await kit.missingAfter('Totalled');
    const { id: accountId } = await accountOf(parcelId);
    const before = await totalOf(accountId);
    await kit.missingAfter('Totalled too');

    const after = await totalOf(accountId, { carrierAccountId: 'none' });

    expect(after).toMatchObject({
      units: (before?.units ?? 0) + 2,
      value: String(Number(before?.value) + 1_800),
      unitsWithoutPrice: 0,
    });
    expect(await rowsOf(variantId, { carrierAccountId: accountId })).toHaveLength(1);
    expect(await rowsOf(variantId, { carrierAccountId: 'none' })).toEqual([]);
  });

  it('puts units the buyer never handed over under no carrier', async () => {
    const { variantId } = await kit.counted('Kept by the buyer');
    const order = await kit.ordered(variantId, 2);
    await kit.sql(
      `UPDATE cod_order SET status = 'Delivered', "dispatchedAt" = now(), "deliveredAt" = now() WHERE id = $1`,
      [order.codOrderId],
    );
    await kit.cameBack(order, 2, { arrived: 1 });

    const [row] = await rowsOf(variantId, { carrierAccountId: 'none' });

    expect(row).toMatchObject({ units: 1, carrierAccount: null, order: { parcelId: null, trackingNumber: null } });
    expect((await totalOf(null))?.units).toBeGreaterThanOrEqual(1);
  });

  it('moves units written off to their own list, with the day they went missing, until they are found', async () => {
    const { id, variantId } = await kit.missingAfter('Given up on');
    const [missing] = await rowsOf(variantId);
    await kit.settled(id, { outcome: 'written-off', quantity: 2 });
    const [open, writtenOff] = [await rowsOf(variantId), await rowsOf(variantId, { kind: 'written-off' })];
    await kit.settled(id, { from: 'written-off', quantity: 2 });

    expect([open, writtenOff]).toEqual([[], [missing]]);
    expect(await rowsOf(variantId, { kind: 'written-off' })).toEqual([]);
  });

  it('keeps units of a product that was deleted since', async () => {
    const { id, variantId } = await kit.missingAfter('Deleted since');
    await kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);

    expect(await rowsOf(variantId)).toMatchObject([{ id, title: 'Deleted since' }]);
  });

  it('has no units of a parcel that turned out lost, and they cannot be settled', async () => {
    const [undone, lost] = [
      await kit.missingAfter('Lost after all', { end: 'delivered' }),
      await kit.missingAfter('Marked lost since'),
    ];
    const lostAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());
    await kit.correctEnd(undone.order, 'lost', { reason: 'Stolen', lostAt, reverseReturnIds: [undone.returnId] });
    await kit.sql('UPDATE cod_order SET "lostAt" = now() WHERE id = $1', [lost.order.codOrderId]);

    const answers = [await kit.ask(undone.id), await kit.ask(lost.id)];

    expect([await rowsOf(undone.variantId), await rowsOf(lost.variantId)]).toEqual([[], []]);
    expect(answers.map(codeOf)).toEqual([
      [404, 'inventory.missing-not-found'],
      [409, 'inventory.missing-parcel-lost'],
    ]);
  });

  it('walks its pages both ways without repeating or missing a row, also when all went missing at once', async () => {
    await kit.sql(`UPDATE goods_back SET "missingSince" = '2026-12-01T10:00:00Z' WHERE "missingQty" > 0`);
    const whole = (await reads.missing({ limit: '100' })).items;
    const query = { limit: '2' };
    const first = await reads.missing(query);
    const second = await reads.missing({ ...query, after: first.pageInfo.endCursor ?? '' });
    const back = await reads.missing({ ...query, before: second.pageInfo.startCursor ?? '' });

    expect(new Set(whole.map(({ since }) => since)).size).toBe(1);
    expect([...first.items, ...second.items]).toEqual(whole.slice(0, 4));
    expect(second.items).toHaveLength(2);
    expect(back.items).toEqual(first.items);
  });

  it('shows no value to a member without the key of buy prices', async () => {
    const { variantId } = await kit.missingAfter('Worth nothing to them');
    const grants = PERMISSION_CATALOG.map(({ key }) => key).filter((key) => key !== 'inventory.buy-prices');
    await dispatching.api().asMember(kit.a(), grants);

    const page = await reads.missing({ limit: '100' });
    await stock.asOwnerOf(kit.a());

    expect(page.items.some((item) => item.variantId === variantId)).toBe(true);
    expect(JSON.stringify(page)).not.toMatch(/"value"|"unitsWithoutPrice"/u);
  });
});
