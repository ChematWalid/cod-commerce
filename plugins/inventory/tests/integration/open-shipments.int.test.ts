import { withoutGenerated } from '@cod/testing';
import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { losing, refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { crashKit } from '../../../carriers/tests/integration/dispatch-crash-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1023);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const buyers = orderProcessKit(suite);
const { crashAt } = crashKit(suite, dispatching);
const { saidNeverSent } = takeoverKit(suite, dispatching);

const BEING_SENT = [409, 'inventory.order-being-sent'];
const IN_DOUBT = [409, 'inventory.order-in-doubt'];
const UNFINISHED = [409, 'inventory.shipment-unfinished'];
const codeOf = ({ status, body }: RestAnswer) => [status, body['code']];

describe('counting while a shipment is unanswered', { timeout: TEST_TIMEOUT_MS }, () => {
  const numberOf = async (order: ConfirmedOrder) => String((await dispatching.orderRowOf(order))['orderNumber']);
  const start = (variantId: string) => stock.batch([{ variantId, quantity: 5 }]);
  const anOrder = async (title: string) => {
    const variantId = await kit.aProduct(title);
    return { variantId, order: await kit.ordered(variantId) };
  };
  const ended = async (parcelId: string): Promise<void> => {
    await kit.sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await dispatching.expire(parcelId);
    await dispatching.reconcile();
  };

  it('no answer: refused until the carrier says it has the parcel, then right', async () => {
    const { variantId, order } = await anOrder('Never answered');
    const parcelId = await dispatching.parcel(order, await dispatching.account('finds'));
    fakes.finds.script.push(losing(new CarrierNoAnswerError()));
    await dispatching.run(parcelId).catch(() => undefined);

    const refused = await start(variantId);
    await ended(parcelId);
    const inDoubt = await start(variantId);
    await suite.app.get(ParcelTakeoverService).runDue();
    const counted = await start(variantId);
    await kit.consume(order);

    expect(codeOf(refused)).toEqual(BEING_SENT);
    expect(refused.body['message']).toBe(
      `Order ${await numberOf(order)} is being sent to the carrier. Try again once the carrier has answered. ` +
        'If this lasts more than 15 minutes, open the order.',
    );
    expect(codeOf(inDoubt)).toEqual(IN_DOUBT);
    expect(inDoubt.body['message']).toBe(
      `Order ${await numberOf(order)} has a parcel the delivery company did not confirm: it may have it. ` +
        'Open the order and answer whether the parcel was sent, then count.',
    );
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(counted.body['items']).toEqual([expect.objectContaining({ onHand: 5, allocated: 0 })]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
  });

  it('a job that died after it called the carrier: counted once a member said it was never sent', async () => {
    const { variantId, order } = await anOrder('Job died');
    const parcelId = await dispatching.parcel(order, await dispatching.account('neither'));
    await crashAt('after callStartedAt', parcelId);

    const refused = await start(variantId);
    await dispatching.expire(parcelId);
    const queued = await dispatching.reconcile();
    await dispatching.run(parcelId);
    const inDoubt = await start(variantId);
    await saidNeverSent(parcelId);
    const counted = await start(variantId);

    expect([refused, inDoubt].map(codeOf)).toEqual([BEING_SENT, IN_DOUBT]);
    expect(queued).toContain(parcelId);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
    expect(counted.body['items']).toEqual([expect.objectContaining({ onHand: 5, allocated: 2 })]);
  });

  it.each([
    ['yes', [], 0],
    ['no', [refusing('wrongPhone')], 2],
  ] as const)("counts after the carrier's %s", async (answer, script, allocated) => {
    const { variantId, order } = await anOrder(`Carrier said ${answer}`);
    const refusals: RestAnswer[] = [];

    await kit.handed(order, async (input, make) => {
      refusals.push(await start(variantId));
      return script[0] === undefined ? make() : script[0](input, make);
    });
    const counted = await start(variantId);

    expect(refusals.map(codeOf)).toEqual([BEING_SENT]);
    expect(counted.body['items']).toEqual([expect.objectContaining({ onHand: 5, allocated })]);
  });

  it("cannot stop either; after the carrier's no it stops, with nothing journalled as dispatched", async () => {
    const { variantId, itemId } = await kit.counted('Stopped while sent');
    const order = await kit.ordered(variantId);
    const refusals: RestAnswer[] = [];

    await kit.handed(order, async (input, make) => {
      refusals.push(await stock.stop(itemId));
      return refusing('wrongPhone')(input, make);
    });
    const stopped = await stock.stop(itemId);
    await kit.consume(order);

    expect(refusals.map(codeOf)).toEqual([BEING_SENT]);
    expect(stopped.status).toBe(204);
    expect(await kit.historyOf(order)).toEqual([]);
  });

  it('a shipment opened by hand has no parcel to wait for, so support is named', async () => {
    const { variantId, order } = await anOrder('By hand');
    await buyers.fulfil(kit.storeOf(kit.a()), order.orderId);

    const refused = await start(variantId);
    const inArabic = await dispatching
      .api()
      .rest(
        'POST',
        '/inventory/batch',
        { inventories: [{ variantId, quantity: 5 }] },
        { 'accept-language': 'ar', 'idempotency-key': '0b8f7a52-6d1c-4e0f-9a34-2f5f0c1d7e61' },
      );
    await kit.moveFulfilment(order, 'Cancelled');
    const counted = await start(variantId);

    const number = await numberOf(order);
    expect(codeOf(refused)).toEqual(UNFINISHED);
    expect(refused.body['message']).toBe(`Order ${number} has an unfinished shipment. Contact support.`);
    expect(refused.body['orderNumber']).toBe(number);
    expect(inArabic.body['message']).toBe(`الطلب ${number} له شحنة غير مكتملة. اتصلوا بالدعم.`);
    expect(counted.status, counted.text).toBe(200);
  });

  it.each([
    ['holds no order permission', []],
    ['sees assigned orders only', ['orders.view']],
  ] as const)('keeps the order number from a member who %s', async (who, grants) => {
    const { variantId, order } = await anOrder(`Hidden from one who ${who}`);
    await buyers.fulfil(kit.storeOf(kit.a()), order.orderId);
    await dispatching.api().asMember(kit.a(), ['inventory.stock.add', ...grants]);

    const refused = await start(variantId);
    await stock.asOwnerOf(kit.a());

    expect(codeOf(refused)).toEqual(UNFINISHED);
    expect(refused.body['message']).toBe('An order has an unfinished shipment. Contact support.');
    expect(refused.body['orderNumber']).toBeNull();
    expect(withoutGenerated(refused.text)).not.toContain(await numberOf(order));
  });
});
