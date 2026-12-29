import { DISPATCH_ROUTES as R, type PermissionKey } from '@cod/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';

const suite = orderStockSuite(931);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const { settle, takeOver, inDoubt, forgetAnswer } = parcelDoubtKit(suite, dispatching, kit);

const editedSince = async (title: string) => {
  const sent = await inDoubt(`${title}, sent`);
  const other = await kit.counted(`${title}, edited to`);
  const { codOrderId } = sent.order;
  await settle(sent.order, { parcelId: sent.parcelId, answer: 'neverSent' });
  const body = await orders.bodyOf(codOrderId, [{ variantId: other.variantId, quantity: 1 }]);
  const { answer } = await orders.editAtPreview(codOrderId, body);
  expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
  return { ...sent, editedTo: other.variantId };
};

const dispatchAgain = ({ codOrderId }: ConfirmedOrder, agentId: string, retryUnanswered: boolean) =>
  dispatching.dispatch({ ids: [codOrderId], agentId, retryUnanswered });

type Edited = Awaited<ReturnType<typeof editedSince>>;

const expectOnlyANewParcelShips = async ({ order, parcelId, accountId, variantId, editedTo }: Edited) => {
  const asked = await dispatchAgain(order, accountId, false);
  const askedJobs = [...dispatching.jobs];
  const again = await dispatchAgain(order, accountId, true);
  const second = dispatching.jobs[0]?.parcelId ?? '';
  await dispatching.run(second);
  await takeOver();
  await kit.consume(order);

  const [first, sent] = [await dispatching.rowOf(parcelId), await dispatching.rowOf(second)];
  expect(asked.failures).toMatchObject([{ reason: 'carrierNoAnswer' }]);
  expect(askedJobs).toEqual([]);
  expect(again.failures).toEqual([]);
  expect(sent['reference']).not.toBe(first['reference']);
  expect(sent).toMatchObject({ state: 'dispatched' });
  expect(first).toMatchObject({ state: 'failed', trackingNumber: null, foundNumber: expect.any(String) as unknown });
  expect(sent['trackingNumber']).not.toBe(first['foundNumber']);
  expect(await dispatching.orderRowOf(order)).toMatchObject({ trackingNumber: sent['trackingNumber'] });
  expect(await dispatching.eventsOf(order)).toHaveLength(1);
  expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
  expect(await kit.levelOf(editedTo)).toEqual({ onHand: 4, allocated: 0 });
  await kit.expectBooksToAgree(editedTo);
};

describe('sending an order whose earlier parcel holds other goods', { timeout: TEST_TIMEOUT_MS }, () => {
  it('never follows the parcel that was found after the order was edited', async () => {
    const edited = await editedSince('Found after the edit');
    await takeOver();
    expect(await dispatching.rowOf(edited.parcelId)).toMatchObject({
      state: 'failed',
      foundNumber: edited.numberAtCarrier,
    });

    await expectOnlyANewParcelShips(edited);
  });

  it('never goes on under the reference of a doubt from before units were kept off the shelf', async () => {
    const edited = await editedSince('Edited before the deploy');
    await forgetAnswer(edited.parcelId);

    await expectOnlyANewParcelShips(edited);
  });
});

describe('sending again while the carrier may have the first parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  const DISPATCH: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.dispatch'];
  const NOT_ALLOWED = { reason: 'resendNotAllowed', detail: null };

  afterEach(() => dispatching.api().asOwner(kit.a()));

  it('needs the key to answer for parcels besides the dispatch key, for one order and for several', async () => {
    const [first, second] = [await editedSince('One of two'), await editedSince('Two of two')];
    for (const { parcelId } of [first, second]) await forgetAnswer(parcelId);
    const ids = [first, second].map(({ order }) => order.codOrderId);
    const agentId = first.accountId;
    const refusedOf = (some: readonly string[]) => some.map((codOrderId) => ({ codOrderId, ...NOT_ALLOWED }));

    await dispatching.api().asMember(kit.a(), DISPATCH);
    const checked = await dispatching.api().rest('POST', R.preflight, { ids, agentId, retryUnanswered: true });
    const single = await dispatchAgain(first.order, agentId, true);
    const bulk = await dispatching.dispatch({ ids, agentId, retryUnanswered: true });
    const jobsWithout = [...dispatching.jobs];
    await dispatching.api().asMember(kit.a(), [...DISPATCH, 'orders.parcels.settle-doubt']);
    const allowed = await dispatching.dispatch({ ids, agentId, retryUnanswered: true });

    expect(checked.body).toEqual({ preflightFailures: refusedOf(ids) });
    expect(single.failures).toEqual(refusedOf([first.order.codOrderId]));
    expect(bulk.failures).toEqual(refusedOf(ids));
    expect(jobsWithout).toEqual([]);
    expect(allowed.failures).toEqual([]);
  });
});
