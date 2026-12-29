import { CodOrderReturnsWriter } from '@cod/plugin-order-intake';
import { CarrierNoAnswerError, ORDER_PLACEMENT_CODES, RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { losing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(991);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const { saidNeverSent } = takeoverKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

/** What an exchange comes to by what became of its parcel (D5322), and what the original may do next. */
describe('what becomes of an exchange', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** Two units given back for one: more credit than the new order costs, so the buyer is owed the rest. */
  const anExchange = async () => {
    const original = await kit.aDelivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchange(original.codOrderId, [{ itemId, quantity: 2 }]);
    return { original, itemId, exchange };
  };
  const moneyOf = async ({ codOrderId }: ConfirmedOrder) =>
    ((await kit.detailOf(codOrderId))['exchange'] as { money: unknown }).money;
  const stateOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);

  it('is pending until its delivery, then due, with the same two amounts', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    const { total, owed } = exchange.amounts;

    // Act
    const pending = await moneyOf(exchange);
    await kit.hear(await kit.sent(exchange), 'delivered');
    const due = await moneyOf(exchange);

    // Assert
    expect(owed).toBe(5_000 - total);
    expect(owed).toBeGreaterThan(0);
    expect(pending).toEqual({ credit: 5_000, state: 'pending', collect: 0, owed });
    expect(due).toEqual({ credit: 5_000, state: 'due', collect: 0, owed });
    expect((await kit.detailOf(original.codOrderId))['exchange']).toEqual({
      ...{ ofOrderId: null, siblingOrderId: exchange.codOrderId, money: null, conflictWith: null },
    });
  });

  it('owes nothing when it is refused at the door, and the original can be exchanged again (case 4a)', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    await kit.hear(await kit.sent(exchange), 'returned');

    // Act
    await kit.consume(exchange.codOrderId);
    const refused = await moneyOf(exchange);
    const view = await kit.viewOf(original.codOrderId);
    const second = await kit.exchange(original.codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect(refused).toEqual({ credit: 5_000, state: 'void', collect: 0, owed: 0 });
    expect(await kit.orderRowOf(original)).toMatchObject({
      status: 'Delivered',
      exchangeSiblingOrderId: second.codOrderId,
    });
    expect(view).toMatchObject({ status: 'ok', items: [{ itemId, left: 2, suggested: 2 }] });
    expect(await stateOf(original)).toEqual([
      ['exchange', 'void'],
      ['exchange', 'planned'],
    ]);
    expect(await kit.orderRowOf(exchange)).toMatchObject({
      exchangeOfOrderId: original.codOrderId,
      exchangeCredit: 5_000,
    });
  });

  it('counts the goods of a refused exchange that came back anyway, and still owes nothing (case 6)', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    await kit.hear(await kit.sent(exchange), 'returned');
    await kit.consume(exchange.codOrderId);

    // Act
    await kit.process(await kit.opened(original.codOrderId, { itemId, quantity: 2 }));

    // Assert
    expect(await stateOf(original)).toEqual([
      ['exchange', 'void'],
      ['after-delivery', 'processed'],
    ]);
    expect(await moneyOf(exchange)).toEqual({ credit: 5_000, state: 'void', collect: 0, owed: 0 });
    expect((await kit.prefill(original.codOrderId)).body).toEqual({ eligible: false, reason: 'nothing-left' });
  });

  it('frees the goods when it is cancelled, and is never restored (case 4b, D5317)', async () => {
    // Arrange
    const { original, itemId, exchange } = await anExchange();
    await kit.cancelAsStaff(exchange);

    // Act
    const cancelled = await moneyOf(exchange);
    const second = await kit.exchange(original.codOrderId, [{ itemId, quantity: 2 }]);
    const actions = (await kit.detailOf(exchange.codOrderId))['allowedActions'];
    const byStaff = await orders.rest('PATCH', `/orders/${exchange.codOrderId}`, { status: 'pending' });
    const byAdministrator = await orders.moveAsSuperAdmin(exchange.orderId, 'Pending');

    // Assert
    expect(cancelled).toEqual({ credit: 5_000, state: 'void', collect: 0, owed: 0 });
    expect(actions).not.toContain('restore');
    expect(refusalOf(byStaff)).toEqual([409, 'order-ops.exchange-restore-refused']);
    expect(byAdministrator.__typename).toBe('OrderStateTransitionError');
    expect(await kit.orderRowOf(exchange)).toMatchObject({ status: 'Cancelled' });
    expect(await kit.orderRowOf(second)).toMatchObject({ exchangeCredit: 5_000 });
    expect(await stateOf(original)).toEqual([
      ['exchange', 'void'],
      ['exchange', 'planned'],
    ]);
  });

  it('blocks another while a cancelled one may still be delivered (case 4c, R18)', async () => {
    // Arrange: cancelled on Vendure's own screen while the carrier was taking the parcel
    const { original, itemId, exchange } = await anExchange();
    await kit.confirm(exchange);
    const { failures } = await kit.dispatch({ ids: [exchange.codOrderId] });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.set(exchange.codOrderId, `status = 'Cancelled'`);

    // Act
    const form = await kit.prefill(original.codOrderId);
    const draft = await kit.draftOf(original.codOrderId, [{ itemId, quantity: 2 }]);
    const during = await kit.place(original.codOrderId, { ...draft, total: 0, credit: 0 });
    await kit
      .api()
      .sql(`UPDATE parcel SET state = 'dispatched', "trackingStatus" = 'returned' WHERE id = $1`, [parcelId]);
    const after = await kit.prefill(original.codOrderId);

    // Assert
    expect(failures).toEqual([]);
    expect(form.body).toEqual({ eligible: false, reason: 'in-progress' });
    expect(refusalOf(during)).toEqual([409, 'returns.exchange-in-progress']);
    expect(fieldsOf(after)).toMatchObject({ eligible: true });
  });

  it('blocks another while the carrier has the parcel of a cancelled one that was said never sent (case 13, R23)', async () => {
    // Arrange: a carrier that cannot be asked again by our reference
    Object.assign(fakes.neither.capabilities, { supportsExchange: true });
    const ordered = await kit.confirmed(undefined, 2);
    const first = await kit.parcel(ordered, await kit.account('neither'));
    await kit.run(first);
    await kit.hear(first, 'delivered');
    const itemId = await kit.lineOf(ordered.codOrderId);
    const exchange = await kit.exchange(ordered.codOrderId, [{ itemId, quantity: 2 }]);
    fakes.neither.script.push(losing(new CarrierNoAnswerError()));
    const parcelId = await kit.sent(exchange);
    await saidNeverSent(parcelId);
    await kit.cancelAsStaff(exchange);
    await kit.api().sql(`UPDATE parcel SET "foundNumber" = 'T-found' WHERE id = $1`, [parcelId]);

    // Act
    const form = await kit.prefill(ordered.codOrderId);
    const draft = await kit.draftOf(ordered.codOrderId, [{ itemId, quantity: 2 }]);
    const placed = await kit.place(ordered.codOrderId, { ...draft, total: 0, credit: 0 });
    await kit.opened(ordered.codOrderId, { itemId, quantity: 2 });

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
    expect(form.body).toEqual({ eligible: false, reason: 'parcel-unconfirmed' });
    expect(refusalOf(placed)).toEqual([409, 'returns.exchange-parcel-unconfirmed']);
    expect(await stateOf(ordered)).toEqual([
      ['exchange', 'void'],
      ['after-delivery', 'open'],
    ]);
  });

  it('ends the exchanges of an order once it is delivered; what is left can still come back (D5321)', async () => {
    // Arrange
    const original = await kit.aDelivered(3);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchange(original.codOrderId, [{ itemId, quantity: 1 }]);
    const blocked = await kit.open(original.codOrderId, [{ itemId, quantity: 1 }]);
    await kit.hear(await kit.sent(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);
    const [own] = await kit.returnsOf(original.codOrderId);
    await kit.process(own?.id ?? '');

    // Act
    const again = await kit.prefill(original.codOrderId);
    const left = await kit.leftOf(original.codOrderId);
    await kit.opened(original.codOrderId, { itemId, quantity: 2 });

    // Assert
    expect(refusalOf({ status: blocked.status, body: blocked.body })).toEqual([409, C.IN_PROGRESS]);
    expect(again.body).toEqual({ eligible: false, reason: 'already-exchanged' });
    expect(left).toEqual({ status: 'ok', left: [2] });
    expect(await stateOf(original)).toEqual([
      ['exchange', 'processed'],
      ['after-delivery', 'open'],
    ]);
  });

  it('exchanges an exchange for what its own goods cost, whatever part was paid in goods (case 8a, D5318, M8)', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    await kit.hear(await kit.sent(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);

    // Act
    const third = await kit.exchange(exchange.codOrderId);

    // Assert
    expect(third.amounts.credit).toBe(2_500);
    const links = [];
    for (const order of [original, exchange, third]) {
      const { exchangeOfOrderId, exchangeSiblingOrderId, exchangeCredit } = await kit.orderRowOf(order);
      links.push([exchangeOfOrderId, exchangeSiblingOrderId, exchangeCredit]);
    }
    expect(links).toEqual([
      [null, exchange.codOrderId, null],
      [original.codOrderId, third.codOrderId, 5_000],
      [exchange.codOrderId, null, 2_500],
    ]);
  });

  it('warns on both orders when it was delivered while its return is stuck, until it reopens (case 12, R19)', async () => {
    // Arrange: cancelled by hand, its goods opened as a return, then the carrier delivered it after all
    const { original, itemId, exchange } = await anExchange();
    await kit.set(exchange.codOrderId, `status = 'Cancelled'`);
    const blocker = await kit.opened(original.codOrderId, { itemId, quantity: 1 });
    await kit.set(exchange.codOrderId, '"deliveredAt" = now()');
    await kit.tell('order.delivered', exchange.codOrderId);
    const flagsOf = async () => {
      const flags = [];
      for (const { codOrderId } of [original, exchange]) {
        flags.push(((await kit.detailOf(codOrderId))['exchange'] as Record<string, unknown>)['conflictWith']);
      }
      return flags;
    };

    // Act
    const stuck = await flagsOf();
    const newExchange = await kit.prefill(original.codOrderId);
    await kit.cancel(blocker);
    const reopened = await flagsOf();

    // Assert
    expect(stuck).toEqual([exchange.codOrderId, original.codOrderId]);
    expect(newExchange.body).toEqual({ eligible: false, reason: 'already-exchanged' });
    expect(reopened).toEqual([null, null]);
    const [given = { id: '' }] = await kit.returnsOf(original.codOrderId);
    expect(await kit.standingToldOf(original.codOrderId)).toEqual([given.id, blocker, given.id]);
    expect(await stateOf(original)).toEqual([
      ['exchange', 'open'],
      ['after-delivery', 'void'],
    ]);
  });

  it('keeps the credit it was placed with: nothing links it again (D5315)', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    const link = { originalId: original.codOrderId, exchangeId: exchange.codOrderId, credit: 9_999 };

    // Act
    const again = kit.inTransaction((scope) => suite.app.get(CodOrderReturnsWriter).link(scope, link));

    // Assert
    await expect(again).rejects.toThrow('link an exchange');
    expect(await kit.orderRowOf(exchange)).toMatchObject({ exchangeCredit: 5_000 });
  });

  it('leaves nothing behind when placing it fails half way', async () => {
    // Arrange: the new order is placed, then found to cost another total
    const original = await kit.aDelivered(1);
    const { body } = await kit.quotedBody(original.codOrderId, [await kit.firstLineOf(original.codOrderId)]);
    const before = await kit.stockIn();

    // Act
    const answer = await kit.place(original.codOrderId, { ...body, total: 1 });
    const retried = await kit.place(original.codOrderId, body);

    // Assert
    expect(refusalOf(answer)).toEqual([409, ORDER_PLACEMENT_CODES.TOTAL_CHANGED]);
    expect(retried.status).toBe(201);
    expect((await kit.stockIn()).allocated).toBe(before.allocated + 1);
    expect(await kit.linksOf(original.codOrderId)).toHaveLength(1);
  });
});
