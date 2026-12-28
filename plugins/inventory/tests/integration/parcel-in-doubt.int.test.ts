import { ParcelTakeoverService } from '@cod/plugin-carriers';
import {
  CARRIER_ACCOUNT_ERROR_CODES,
  CARRIER_ROUTES,
  CarrierNoAnswerError,
  DISPATCH_ROUTES as R,
  ORDER_CARRIER_ERROR_CODES as C,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { losing, refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { pathOf, type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(1031);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const { unconfirmed } = takeoverKit(suite, dispatching);

const PARCEL_IN_DOUBT = [409, 'order-ops.parcel-in-doubt'];
const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';
const codeOf = (answer: Parameters<typeof fieldsOf>[0]) => [answer.status, fieldsOf(answer)['code']];
const post = (path: string, body: object = {}) => dispatching.api().rest('POST', path, body);
const settle = ({ codOrderId }: ConfirmedOrder, body: object) => post(pathOf(R.settleDoubt, codOrderId), body);
const cancel = ({ codOrderId }: ConfirmedOrder) => post(`/orders/cancel/${codOrderId}`);
const takeOver = () => suite.app.get(ParcelTakeoverService).runDue();
const asOwner = () => dispatching.api().asOwner(kit.a());

async function inDoubt(title: string, isAtCarrier = true) {
  const { variantId } = await kit.counted(title);
  const lost = await unconfirmed(isAtCarrier, await kit.ordered(variantId, 2));
  return { ...lost, variantId };
}

const livingOf = async (order: ConfirmedOrder) =>
  (await dispatching.fulfilmentsOf(order)).map(({ state }) => state).filter((state) => state !== 'Cancelled');

describe('the units of an unanswered dispatch', { timeout: TEST_TIMEOUT_MS }, () => {
  it('stay off the shelf, and the order takes no change but its contact', async () => {
    const { variantId, order } = await inDoubt('Kept off the shelf');

    const body = await orders.bodyOf(order.codOrderId, [{ variantId, quantity: 1 }]);
    const edited = await orders.edit(order.codOrderId, body);
    const cancelled = await cancel(order);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.historyOf(order)).toEqual([]);
    expect(codeOf(cancelled)).toEqual(PARCEL_IN_DOUBT);
    expect(codeOf(edited)).toEqual(PARCEL_IN_DOUBT);
    await expect(kit.moveFulfilment(order, 'Cancelled')).rejects.toThrow('order-ops.parcel-in-doubt');
    expect(await livingOf(order)).toEqual(['Pending']);
  });

  it('stay off the shelf when a second attempt is refused, and come back once the first is answered for', async () => {
    const { variantId, order, parcelId } = await inDoubt('Refused the second time');
    const agentId = await dispatching.account('finds');
    await dispatching.dispatch({ ids: [order.codOrderId], agentId, retryUnanswered: true });
    fakes.finds.script.push(refusing('wrongPhone'));
    await dispatching.run(dispatching.jobs[0]?.parcelId ?? '');
    const refused = await kit.levelOf(variantId);

    const settled = await settle(order, { parcelId, answer: 'neverSent' });

    expect(refused).toEqual({ onHand: 3, allocated: 0 });
    expect(settled.body).toEqual({ outcome: 'neverSent', shortItems: [] });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it('stay off the shelf when the second parcel, which carried the order, is taken back', async () => {
    const { variantId, order, parcelId } = await inDoubt('Second one taken back');
    const agentId = await dispatching.account('finds');
    await dispatching.dispatch({ ids: [order.codOrderId], agentId, retryUnanswered: true });
    const second = dispatching.jobs[0]?.parcelId ?? '';
    await dispatching.run(second);
    await kit.consume(order);

    await kit.undispatched(order, second);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await livingOf(order)).toEqual(['Pending']);
    expect(codeOf(await cancel(order))).toEqual(PARCEL_IN_DOUBT);
    expect((await settle(order, { parcelId, answer: 'neverSent' })).status).toBe(200);
    await kit.consume(order);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('the carrier has a parcel it never confirmed', { timeout: TEST_TIMEOUT_MS }, () => {
  it('ships what was sent, once', async () => {
    const { variantId, order, numberAtCarrier } = await inDoubt('Late yes');

    await takeOver();
    await takeOver();
    await kit.consume(order);

    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingNumber: numberAtCarrier });
    expect(await dispatching.eventsOf(order)).toHaveLength(1);
    expect(await kit.historyOf(order)).toMatchObject([{ reason: 'order_dispatched', direction: 'out', quantity: 2 }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('gives the units back once it proves that it has none', async () => {
    const { variantId, order, parcelId } = await inDoubt('Proven none', false);
    await dispatching
      .api()
      .sql(`UPDATE parcel SET "callStartedAt" = "callStartedAt" - interval '2 hours' WHERE id = $1`, [parcelId]);

    await takeOver();
    await takeOver();

    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'failed', neverSentBy: 'carrier' });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    expect((await cancel(order)).status).toBe(200);
    await kit.expectBooksToAgree(variantId);
  });

  it('changes nothing by itself after "never sent", and a member can still have the order follow it', async () => {
    const { variantId, order, parcelId, numberAtCarrier } = await inDoubt('Found after all');
    await settle(order, { parcelId, answer: 'neverSent' });

    await takeOver();
    const warned = await dispatching.api().rest('GET', pathOf(R.doubts, order.codOrderId));
    const before = await kit.levelOf(variantId);
    const followed = await settle(order, { parcelId, answer: 'carrierHasIt' });

    expect(warned.body).toEqual([
      expect.objectContaining({ state: 'notAdopted', foundNumber: numberAtCarrier, answers: ['carrierHasIt'] }),
    ]);
    expect(before).toEqual({ onHand: 5, allocated: 2 });
    expect(followed.body).toEqual({ outcome: 'shipped', shortItems: [] });
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingNumber: numberAtCarrier });
    await kit.consume(order);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('POST /orders/:id/parcel-doubts/settle', { timeout: TEST_TIMEOUT_MS }, () => {
  it('ships with a typed number and records who said so', async () => {
    const { order, parcelId } = await inDoubt('Typed number', false);
    const answer = { parcelId, answer: 'carrierHasIt' };

    const without = await settle(order, answer);
    const malformed = await settle(order, { ...answer, trackingNumber: ' ' });
    const settled = await settle(order, { ...answer, trackingNumber: `TYPED-${parcelId}` });

    expect([codeOf(without), malformed.status]).toEqual([[422, C.TRACKING_NUMBER_REQUIRED], 422]);
    expect(settled.body).toEqual({ outcome: 'shipped', shortItems: [] });
    const rows = await dispatching
      .api()
      .sql(`SELECT kind, "actorKind", payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'edit'`, [
        order.codOrderId,
      ]);
    expect(rows).toEqual([{ kind: 'edit', actorKind: 'staff', payload: { changedFields: ['parcelAtCarrier'] } }]);
  });

  it('answers 403 without its key, and 404 for an order of another business', async () => {
    const { order, parcelId } = await inDoubt('Not theirs to answer');
    const body = { parcelId, answer: 'neverSent' };
    await dispatching.api().asMember(kit.a(), ['orders.view', 'orders.view-all', 'orders.dispatch']);
    const withoutKey = await settle(order, body);
    await dispatching.api().asOwner(kit.b());
    const foreign = await settle(order, body);
    await asOwner();

    expect(withoutKey.status).toBe(403);
    expect(codeOf(foreign)).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ neverSentAt: null });
  });

  it('lets one of two members win, and tells the other the answer given', async () => {
    const { variantId, order, parcelId } = await inDoubt('Two at once');
    const never = () => settle(order, { parcelId, answer: 'neverSent' });

    const answers = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [never, never]);

    const codes = answers.map((one) => (one.status === 'fulfilled' ? codeOf(one.value) : String(one.reason)));
    expect(codes).toEqual([
      [200, undefined],
      [409, C.PARCEL_ANSWERED],
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the carrier', [409, C.PARCEL_ANSWERED], { onHand: 3, allocated: 0 }, 'Shipped'],
    ['the member', [200, undefined], { onHand: 5, allocated: 2 }, 'Confirmed'],
  ] as const)('against a late yes, %s first', async (first, answered, level, status) => {
    const { variantId, order, parcelId } = await inDoubt(`Late yes against never sent, ${first} first`);
    const never = (): Promise<unknown> => settle(order, { parcelId, answer: 'neverSent' });
    const sides = first === 'the carrier' ? [takeOver, never] : [never, takeOver];

    const handled = await kit.whileHeld<unknown>(LOCK_ORDER_SQL, order.orderId, sides);

    const said = handled[sides.indexOf(never)];
    expect(said?.status === 'fulfilled' ? codeOf(said.value as RestAnswer) : said).toEqual(answered);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status });
    expect(await kit.levelOf(variantId)).toEqual(level);
  });
});

describe('a doubt from before units were kept off the shelf (D6146)', { timeout: TEST_TIMEOUT_MS }, () => {
  const asP5LeftIt = async (title: string) => {
    const lost = await inDoubt(title);
    await settle(lost.order, { parcelId: lost.parcelId, answer: 'neverSent' });
    await dispatching
      .api()
      .sql(`UPDATE parcel SET "neverSentAt" = NULL, "neverSentBy" = NULL WHERE id = $1`, [lost.parcelId]);
    return lost;
  };

  it('refuses a cancel without an open fulfilment, and ships the unchanged order once the carrier answers', async () => {
    const { variantId, order } = await asP5LeftIt('Unchanged since');

    const cancelled = await cancel(order);
    await takeOver();
    await kit.consume(order);

    expect(codeOf(cancelled)).toEqual(PARCEL_IN_DOUBT);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('moves no stock when it is answered with "never sent"', async () => {
    const { variantId, order, parcelId } = await asP5LeftIt('Nothing to give back');

    const settled = await settle(order, { parcelId, answer: 'neverSent' });

    expect(settled.status).toBe(200);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
  });
});

describe('a carrier account with a parcel in doubt', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is deleted only once someone answered for it', async () => {
    const { order, parcelId, accountId } = await inDoubt('Account to delete', false);
    const remove = () => dispatching.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));

    const refused = await remove();
    await settle(order, { parcelId, answer: 'neverSent' });

    expect(codeOf(refused)).toEqual([409, CARRIER_ACCOUNT_ERROR_CODES.HAS_PARCELS_IN_DOUBT]);
    expect((await remove()).status).toBeLessThan(300);
  });
});

it('a job whose carrier made the parcel tells nobody that it left', { timeout: TEST_TIMEOUT_MS }, async () => {
  const { variantId } = await kit.counted('Told nobody');
  const order = await kit.ordered(variantId, 2);
  const parcelId = await dispatching.parcel(order, await dispatching.account('neither'));
  fakes.neither.script.push(losing(new CarrierNoAnswerError()));

  await dispatching.run(parcelId);

  expect(await dispatching.eventsOf(order)).toEqual([]);
  expect(await livingOf(order)).toEqual(['Pending']);
});
