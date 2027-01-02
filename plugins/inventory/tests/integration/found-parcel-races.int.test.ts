import { FoundOrderPlacer } from '@cod/plugin-order-intake';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { editedSinceKit, parcelDoubtKit } from './parcel-doubt-kit';

const suite = orderStockSuite(459);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const { takeOver, nextCheck, forgetAnswer } = doubts;
const editedSince = editedSinceKit(orders, kit, doubts);
const found = foundOrderKit(dispatching, kit, doubts);

const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';
const NEW_PHONE = '+213555190077';

const phoneEdit = async (order: ConfirmedOrder, lines: Parameters<typeof orders.bodyOf>[1], phone = NEW_PHONE) => {
  const body = await orders.bodyOf(order.codOrderId, lines);
  return orders.editAtPreview(order.codOrderId, { ...body, client: { ...body.client, phone } });
};
const phoneOf = async (order: ConfirmedOrder) => {
  const { phoneE164, customerName } = await dispatching.orderRowOf(order);
  const { customerId } = await orders.vendureOf(order.orderId);
  return { phoneE164, customerName, customerId };
};

describe('two at once about one found parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('two members click: one order', async () => {
    const { order, parcelId, variantId } = await editedSince('Two clicks');
    await takeOver();
    const click = async () => (await found.makeFor(order, parcelId)).status;

    const clicks = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [click, click]);
    const made = await found.onlyOwnOrderOf(order);
    await kit.consume(made);

    expect(clicks.map((one) => (one.status === 'fulfilled' ? one.value : one.reason) as unknown)).toEqual([200, 409]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('two reports of the carrier: one order', async () => {
    const { order, parcelId, variantId } = await editedSince('Two reports');
    await forgetAnswer(parcelId);

    const report = () => nextCheck(parcelId);

    await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, [report, report]);
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the click', ['click', 'cancel']],
    ['the cancel', ['cancel', 'click']],
  ] as const)('a cancel of the first order, %s first: both happen', async (first, turns) => {
    const { order, parcelId, variantId, editedTo } = await editedSince(`Cancelled meanwhile, ${first}`);
    await takeOver();
    const sides = {
      click: async () => (await found.makeFor(order, parcelId)).status,
      cancel: async () => (await dispatching.api().rest('POST', `/orders/cancel/${order.codOrderId}`, {})).status,
    };

    const finished = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(finished).toEqual([200, 200].map((value) => ({ status: 'fulfilled', value })));
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.levelOf(editedTo)).toEqual({ onHand: 5, allocated: 0 });
    for (const id of [variantId, editedTo]) await kit.expectBooksToAgree(id);
  });

  it.each([
    ['the click', ['click', 'phone']],
    ['the phone', ['phone', 'click']],
  ] as const)('a corrected phone, %s first: both orders end with it', async (first, turns) => {
    const { order, parcelId, editedTo } = await editedSince(`Phone meanwhile, ${first}`);
    await takeOver();
    const phone = first === 'the click' ? '+213555190078' : '+213555190079';
    const sides = {
      click: async (): Promise<unknown> => (await found.makeFor(order, parcelId)).status,
      phone: async (): Promise<unknown> =>
        (await phoneEdit(order, [{ variantId: editedTo, quantity: 1 }], phone)).answer.status,
    };

    await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );
    const made = await found.onlyOwnOrderOf(order);

    expect(await phoneOf(made)).toEqual(await phoneOf(order));
    expect((await phoneOf(made)).phoneE164).toBe(phone);
  });
});

describe('a parcel found while another one of its order is being sent', { timeout: TEST_TIMEOUT_MS }, () => {
  const foundMeanwhile = async (title: string) => {
    const lost = await doubts.inDoubt(title);
    const agentId = await dispatching.account('finds');
    await dispatching.dispatch({ ids: [lost.order.codOrderId], agentId, retryUnanswered: true });
    const second = dispatching.jobs[0]?.parcelId ?? '';
    await takeOver();
    expect(await dispatching.rowOf(lost.parcelId)).toMatchObject({ foundNumber: lost.numberAtCarrier });
    expect(await found.ownOrdersOf(lost.order)).toEqual([]);
    expect(await found.doubtsOf(lost.order)).toMatchObject([{ leadsTo: null, blockedBy: 'siblingLeaving' }]);
    return { ...lost, second };
  };

  it('is followed by the first order once the other one is refused', async () => {
    const { order, parcelId, second, variantId, numberAtCarrier } = await foundMeanwhile('Other one refused');
    fakes.finds.script.push(refusing('wrongPhone'));
    await dispatching.run(second);

    await nextCheck(parcelId);
    await kit.consume(order);

    expect(await found.ownOrdersOf(order)).toEqual([]);
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingNumber: numberAtCarrier });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('gets an order of its own once the other one is accepted', async () => {
    const { order, parcelId, second, variantId } = await foundMeanwhile('Other one accepted');
    await dispatching.run(second);

    await nextCheck(parcelId);
    for (const one of [order, await found.onlyOwnOrderOf(order)]) await kit.consume(one);

    expect(await kit.levelOf(variantId)).toEqual({ onHand: 1, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a corrected phone', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['the first order', 'the order of the found parcel'] as const)(
    'on %s reaches the other, whose buyer keeps the name',
    async (side) => {
      const { order, parcelId, variantId, editedTo } = await editedSince(`Phone on ${side}`);
      const made = await found.foundByTheCarrier(order, parcelId);
      const isOnFirst = side === 'the first order';
      const [edited, other] = isOnFirst ? [order, made] : [made, order];
      const line = isOnFirst ? { variantId: editedTo, quantity: 1 } : { variantId, quantity: 2 };
      const before = await phoneOf(other);

      const { answer } = await phoneEdit(edited, [line]);

      expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
      const after = await phoneOf(other);
      expect(after).toEqual({ ...(await phoneOf(edited)), customerName: before.customerName });
      expect(after.phoneE164).toBe(NEW_PHONE);
    },
  );
});

describe('an order that could not be made', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('still shows the parcel, moves no stock, and is made by the next check', async () => {
    const { order, parcelId, variantId, numberAtCarrier } = await editedSince('Failed once');
    await forgetAnswer(parcelId);
    const placing = vi.spyOn(suite.app.get(FoundOrderPlacer), 'place').mockRejectedValueOnce(new Error('down'));

    await takeOver();
    const noted = [await dispatching.rowOf(parcelId), await found.ownOrdersOf(order), await kit.levelOf(variantId)];
    placing.mockRestore();
    await nextCheck(parcelId);
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(noted).toMatchObject([
      { state: 'failed', foundNumber: numberAtCarrier, ownOrderId: null },
      [],
      { onHand: 5, allocated: 0 },
    ]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});
