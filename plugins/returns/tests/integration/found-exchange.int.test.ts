import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { DISPATCH_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { FoundExchangeService } from '../../application/found-exchange.service';
import { ReturnRefunds } from '../../index';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit, type NewLines, refusalOf } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(473);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const { unconfirmed, saidNeverSent } = takeoverKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

type Exchanged = Awaited<ReturnType<typeof kit.confirmedExchange>>;
type Found = Exchanged & { readonly found: ConfirmedOrder & { readonly parcelId: string } };

const acceptance = acceptanceKit(dispatching);
const goods = packGoodsKit(suite);

const check = () => suite.app.get(ParcelTakeoverService).runDue();
const provenNone = (parcelId: string) =>
  kit.api().sql(`UPDATE parcel SET "neverSentBy" = 'carrier' WHERE id = $1`, [parcelId]);
const foundOrdersOf = ({ codOrderId }: ConfirmedOrder) =>
  kit.api().sql<Found['found']>(
    `SELECT made.id::text AS "codOrderId", made."orderId"::text AS "orderId", made."storeId"::text AS "storeId",
       parcel.id::text AS "parcelId"
     FROM cod_order made JOIN parcel ON parcel."codOrderId" = made.id WHERE made."foundParcelOfOrderId" = $1`,
    [codOrderId],
  );
const cancelled = ({ exchange }: Exchanged) => kit.cancelAsStaff(exchange);

const foundAfter = async (meanwhile: (made: Exchanged) => Promise<unknown>, lines?: NewLines): Promise<Found> => {
  const made = await kit.confirmedExchange(lines);
  const { parcelId } = await unconfirmed(true, made.exchange);
  await saidNeverSent(parcelId);
  await meanwhile(made);
  await check();
  const path = pathOf(DISPATCH_ROUTES.settleDoubt, made.exchange.codOrderId);
  const answer = await kit.api().rest('POST', path, { parcelId, answer: 'carrierHasIt' });
  expect([answer.status, answer.body['outcome']], answer.text).toEqual([200, 'ownOrder']);
  const [found, ...more] = await foundOrdersOf(made.exchange);
  if (found === undefined) throw new Error('No order was made for the found parcel');
  expect(more).toEqual([]);
  return { ...made, found };
};
const heardTwice = async ({ parcelId, codOrderId }: Found['found'], end: 'returned' | 'delivered') => {
  for (let time = 0; time < 2; time += 1) {
    await kit.hear(parcelId, end);
    await kit.consume(codOrderId);
  }
};
const exchangeOf = async ({ codOrderId }: ConfirmedOrder) =>
  (await kit.detailOf(codOrderId))['exchange'] as Record<string, unknown>;
const standingCreditsOf = (made: Found) =>
  kit.inTransaction(async (scope) => {
    const refunds = suite.app.get(ReturnRefunds);
    const standing: string[] = [];
    for (const { codOrderId } of [made.exchange, made.found]) {
      if (await refunds.creditStands(scope, codOrderId)) standing.push(codOrderId);
    }
    return standing;
  });

describe('a found exchange parcel gets an exchange order of the same first order', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('with the frozen credit, and holds the goods that come back once it was delivered', async () => {
    const made = await foundAfter(cancelled);
    const { original, exchange, found } = made;
    const { credit, collect, owed } = exchange.amounts;
    const planned = await kit.statesOf(original);

    await heardTwice(found, 'delivered');

    expect(planned).toEqual([
      ['exchange', 'void', 2],
      ['exchange', 'planned', 2],
    ]);
    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'void', 2],
      ['exchange', 'open', 2],
    ]);
    expect(await exchangeOf(found)).toMatchObject({
      ...{ ofOrderId: original.codOrderId, conflictWith: null },
      money: { credit, state: 'due', collect, owed },
    });
    expect(await exchangeOf(exchange)).toMatchObject({ money: { credit, state: 'void', collect: 0, owed: 0 } });
    expect(await exchangeOf(original)).toMatchObject({ siblingOrderId: found.codOrderId });
    expect(await standingCreditsOf(made)).toEqual([found.codOrderId]);
    expect((await kit.linksOf(original.codOrderId)).map(({ linkedOrderId }) => linkedOrderId)).toEqual([
      exchange.codOrderId,
      found.codOrderId,
    ]);
  });

  it('and no other exchange can be placed while it travels', async () => {
    const { original, itemId } = await foundAfter(cancelled);

    const prefilled = await kit.prefill(original.codOrderId);
    const body = await kit.draftOf(original.codOrderId, [{ itemId, quantity: 1 }]);
    const placed = await kit.place(original.codOrderId, { ...body, total: 0, credit: 0 });

    expect(prefilled.body).toEqual({ eligible: false, reason: 'already-exchanged' });
    expect(refusalOf(placed)).toEqual([409, 'returns.exchange-already-exchanged']);
  });

  it('warns on both orders when the goods came back otherwise before it was delivered', async () => {
    const { original, found } = await foundAfter(async (made) => {
      await cancelled(made);
      await kit.process(await kit.opened(made.original.codOrderId, { itemId: made.itemId, quantity: 1 }));
    });

    await heardTwice(found, 'delivered');

    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'void', 2],
      ['after-delivery', 'processed', 1],
      ['exchange', 'void', 2],
    ]);
    expect(await exchangeOf(found)).toMatchObject({ conflictWith: original.codOrderId });
    expect(await exchangeOf(original)).toMatchObject({ conflictWith: found.codOrderId });
  });

  it('warns, and its credit counts once, when the exchange was sent again and both arrived', async () => {
    const again = { parcelId: '' };
    const made = await foundAfter(async ({ exchange }) => {
      again.parcelId = await kit.dispatched(exchange);
    });
    const { original, exchange, found } = made;

    await heardTwice({ ...exchange, parcelId: again.parcelId }, 'delivered');
    await heardTwice(found, 'delivered');

    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'open', 2],
      ['exchange', 'void', 2],
    ]);
    expect(await exchangeOf(original)).toMatchObject({
      ...{ siblingOrderId: exchange.codOrderId, conflictWith: found.codOrderId },
    });
    expect(await standingCreditsOf(made)).toEqual([exchange.codOrderId]);
  });

  it('becomes the current one when the exchange sent again came back and it was delivered', async () => {
    const again = { parcelId: '' };
    const made = await foundAfter(async ({ exchange }) => {
      again.parcelId = await kit.dispatched(exchange);
    });
    const { original, exchange, found } = made;
    await heardTwice({ ...exchange, parcelId: again.parcelId }, 'returned');
    const before = await exchangeOf(original);

    await heardTwice(found, 'delivered');

    expect(before).toMatchObject({ siblingOrderId: exchange.codOrderId });
    expect(await exchangeOf(original)).toMatchObject({ siblingOrderId: found.codOrderId, conflictWith: null });
    expect(await kit.statesOf(original)).toEqual([
      ['exchange', 'void', 2],
      ['exchange', 'open', 2],
    ]);
    expect(await standingCreditsOf(made)).toEqual([found.codOrderId]);
  });

  it('takes the answer that the buyer kept everything as any exchange does', async () => {
    const { found, exchange } = await foundAfter(cancelled);
    await heardTwice(found, 'delivered');

    await acceptance.accepted(found.codOrderId, { kept: await acceptance.keptOf(found.codOrderId) });

    expect(await acceptance.storedOf(found.codOrderId)).toMatchObject({
      ...{ acceptedTotal: null, returnedCash: null, cash: exchange.amounts.collect },
    });
  });

  it('carries the contents of its pack, and takes the answer that the buyer kept only some of them', async () => {
    const { pack, red, cap } = await goods.aShirtAndCap(suite.fixtures.a.stores[0], 'Found in a parcel');
    const { found } = await foundAfter(cancelled, [packLine(pack, [red, cap])]);
    await heardTwice(found, 'delivered');

    const kept = await acceptance.keptOf(found.codOrderId, 1, 0);
    const { refusedReturnId } = await acceptance.accepted(found.codOrderId, { kept });

    expect((await goods.itemsOf(found.codOrderId)).flatMap(({ components }) => components)).toMatchObject([
      { variantId: red, quantity: 1 },
      { variantId: cap, quantity: 1 },
    ]);
    const stored = await acceptance.unitsOf(found.codOrderId);
    expect(stored.reduce((sum, { acceptedQuantity }) => sum + (acceptedQuantity ?? 0), 0)).toBe(1);
    expect(await acceptance.storedOf(found.codOrderId)).toMatchObject({
      ...{ acceptedTotal: expect.any(Number) as number, returnedCash: null },
    });
    expect(refusedReturnId).not.toBeNull();
  });

  it.each([
    ['lost', ({ parcelId }: Found['found']) => kit.markLost(parcelId)],
    ['refused at the door', (found: Found['found']) => heardTwice(found, 'returned')],
  ])('owes nothing once it is %s, and the first order can be exchanged again', async (_end, ended) => {
    const made = await foundAfter(cancelled);

    await ended(made.found);

    expect(await exchangeOf(made.found)).toMatchObject({ money: { state: 'void', collect: 0, owed: 0 } });
    expect(fieldsOf(await kit.prefill(made.original.codOrderId))).toMatchObject({ eligible: true });
    expect(await standingCreditsOf(made)).toEqual([]);
  });
});

describe('a found exchange parcel beside other work on the first order', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('and a new exchange at the same moment never hold the goods twice', async () => {
    const made = await kit.confirmedExchange();
    const { parcelId } = await unconfirmed(true, made.exchange);
    await saidNeverSent(parcelId);
    await provenNone(parcelId);
    await cancelled(made);
    const { codOrderId } = made.original;
    const { body } = await kit.quotedBody(codOrderId, [{ itemId: made.itemId, quantity: 2 }]);

    const [checked, placed] = await kit.whileHeld<unknown>(
      codOrderId,
      () => [check(), kit.place(codOrderId, body).then(refusalOf)],
      () => Promise.resolve(),
    );

    const inProgress = (await kit.returnsOf(codOrderId)).filter(({ state }) => state === 'planned');
    expect(checked).toMatchObject({ failed: 0 });
    expect(await foundOrdersOf(made.exchange)).toHaveLength(1);
    expect([
      [201, undefined],
      [409, 'returns.exchange-already-exchanged'],
    ]).toContainEqual(placed);
    expect(inProgress).toHaveLength(1);
  });

  it('is never linked by another business', async () => {
    const { original, exchange } = await kit.confirmedExchange();
    const before = await kit.returnsOf(original.codOrderId);
    const own = await kit.confirmed();

    const linked = kit.inTransaction(
      (scope) =>
        suite.app.get(FoundExchangeService).follow(scope, {
          ...{ storeId: exchange.storeId, sentForId: exchange.codOrderId, exchangeId: own.codOrderId },
        }),
      suite.fixtures.b,
    );

    await expect(linked).rejects.toThrow('is no exchange');
    expect(await kit.returnsOf(original.codOrderId)).toEqual(before);
    expect(await kit.orderRowOf(own)).toMatchObject({ exchangeOfOrderId: null });
  });
});
