import { RateLimiter } from '@cod/plugin-rate-limit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { crashKit } from '../../../carriers/tests/integration/dispatch-crash-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { JOIN_AS_COUNTING_SQL } from '../../../order-intake/tests/integration/deadlock-kit';
import { packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(891);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const packs = packStockKit(suite, orders, kit);
const { breakShipping } = crashKit(suite, dispatching);

const codeOf = ({ status, body }: RestAnswer) => [status, body['code']];
const count = (variantId: string) => stock.batch([{ variantId, quantity: 5 }]);

let mend = (): void => undefined;
afterEach(() => {
  mend();
});

async function acceptedNotShipped(order: ConfirmedOrder): Promise<string> {
  const parcelId = await dispatching.parcel(order, await dispatching.account('finds'));
  mend = breakShipping();
  await dispatching.run(parcelId).catch(() => undefined);
  expect(await dispatching.rowOf(parcelId)).toMatchObject({
    state: 'dispatching',
    trackingNumber: expect.any(String) as string,
  });
  return parcelId;
}

describe('counting while a parcel the carrier accepted is not shipped yet', { timeout: TEST_TIMEOUT_MS }, () => {
  it('starts, and the books agree once it ships and after it is taken back', async () => {
    const variantId = await kit.aProduct('Accepted, then counted');
    const order = await kit.ordered(variantId);
    const parcelId = await acceptedNotShipped(order);

    const counted = await count(variantId);
    mend();
    await dispatching.run(parcelId);
    await kit.consume(order);
    const shipped = await kit.levelOf(variantId);
    await kit.expectBooksToAgree(variantId);
    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(counted.status, counted.text).toBe(200);
    expect(shipped).toEqual({ onHand: 5, allocated: 0 });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 7, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it('asks nothing of a count, which says the units are packed and wait for pickup', async () => {
    const { variantId, itemId } = await kit.counted('Accepted, then counted again');
    await acceptedNotShipped(await kit.ordered(variantId));

    expect((await stock.countOf(itemId)).body).toMatchObject({ questions: [], awaitingPickup: 2 });
  });

  it('starts for a product that left inside a pack, and the books agree once it ships', async () => {
    const [shirt, cap] = [await kit.aProduct('Accepted shirt'), await kit.aProduct('Accepted cap')];
    const pack = await packs.packOf('Accepted pack', shirt, cap);
    const order = await packs.ordered([packLine(pack, [shirt, cap], 2)]);
    const parcelId = await acceptedNotShipped(order);

    const counted = await count(shirt);
    mend();
    await dispatching.run(parcelId);
    await kit.consume(order);

    expect(counted.status, counted.text).toBe(200);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.levelOf(shirt)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(shirt);
  });

  it('stops, and the history keeps the units that left while they were counted', async () => {
    const { variantId, itemId } = await kit.counted('Accepted, then stopped');
    const order = await kit.ordered(variantId);
    const parcelId = await acceptedNotShipped(order);

    const stopped = await stock.stop(itemId);
    mend();
    await dispatching.run(parcelId);
    await kit.consume(order);

    expect(stopped.status, stopped.text).toBe(204);
    expect(await kit.historyOf(order)).toMatchObject([{ reason: 'order_dispatched', direction: 'out', quantity: 2 }]);
    await kit.expectBooksToAgree(variantId);
  });

  it('stops, and a parcel taken back after it invents no unit', async () => {
    const { variantId, itemId } = await kit.counted('Accepted, stopped, taken back');
    const order = await kit.ordered(variantId);
    const parcelId = await acceptedNotShipped(order);
    await stock.stop(itemId);
    mend();
    await dispatching.run(parcelId);
    await kit.consume(order);
    const { onHand } = await kit.levelOf(variantId);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect((await kit.levelOf(variantId)).onHand).toBe(onHand);
    expect(await kit.historyOf(order)).toMatchObject([{ reason: 'order_dispatched', direction: 'out', quantity: 2 }]);
    expect((await kit.movesOf(order)).map(({ units, isCounted }) => [units, isCounted])).toEqual([
      [2, true],
      [-2, false],
    ]);
  });

  it.each(['the count', 'the shipping'] as const)('agrees with the shipping, %s first', async (first) => {
    const variantId = await kit.aProduct(`Counted while it ships, ${first} first`);
    const order = await kit.ordered(variantId);
    const parcelId = await acceptedNotShipped(order);
    mend();
    const counting = (): Promise<unknown> => count(variantId);
    const shipping = (): Promise<unknown> => dispatching.run(parcelId);
    const sides = first === 'the count' ? [counting, shipping] : [shipping, counting];

    const done = await kit.whileHeld<unknown>(JOIN_AS_COUNTING_SQL, variantId, sides);
    await kit.consume(order);

    expect(done.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    const counted = done[sides.indexOf(counting)];
    expect(counted).toMatchObject({ value: { status: 200 } });
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('counting while a parcel waits for its turn', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is refused with how long that may last and whom to ask then', async () => {
    const variantId = await kit.aProduct('Waits for its turn');
    const order = await kit.ordered(variantId);
    const parcelId = await dispatching.parcel(order, await dispatching.account('finds'));
    const limiter = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
    limiter.mockResolvedValue({ allowed: false, retryAfterSeconds: 1, exhausted: true });
    mend = () => {
      limiter.mockRestore();
    };
    await dispatching.run(parcelId);
    mend();

    const refused = await count(variantId);
    const inArabic = await dispatching
      .api()
      .rest(
        'POST',
        '/inventory/batch',
        { inventories: [{ variantId, quantity: 5 }] },
        { 'accept-language': 'ar', 'idempotency-key': '5d0f1c52-1f0e-4f2b-8f6e-0a9b7c3d2e14' },
      );

    await kit.sql(`UPDATE parcel SET "callStartedAt" = "stateAt" - interval '1 day' WHERE id = $1`, [parcelId]);
    const sentAgain = await count(variantId);

    const number = String((await dispatching.orderRowOf(order))['orderNumber']);
    expect(codeOf(refused)).toEqual([409, 'inventory.order-waiting']);
    expect(codeOf(sentAgain)).toEqual([409, 'inventory.order-waiting']);
    expect(refused.body['message']).toBe(
      `Order ${number} is waiting for its turn to be sent to the carrier. Try again once it has been sent. ` +
        'If this lasts more than 2 hours, contact support.',
    );
    expect(inArabic.body['message']).toBe(
      `الطلب ${number} ينتظر دوره في الإرسال إلى شركة التوصيل. أعيدوا المحاولة بعد إرساله. إذا استمر ذلك أكثر من ساعتين، اتصلوا بالدعم.`,
    );
  });
});
