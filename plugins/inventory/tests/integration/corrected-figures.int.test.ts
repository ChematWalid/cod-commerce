import { asOperationContext, BuyerOrders, OrderSamples } from '@cod/plugin-order-intake';
import {
  BUSINESS_TIME_ZONE,
  CORRECTED_PARCEL_ENDS,
  type CorrectedParcelEnd,
  dayOf,
  PARCEL_ENDS,
  type ParcelEnd,
  toStoreId,
} from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(949);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };

type Source = 'staff' | 'carrier';
type Sent = Awaited<ReturnType<typeof kit.sentAndHeard>>;

const CASES = (['staff', 'carrier'] as const).flatMap((source) =>
  PARCEL_ENDS.filter((from) => source === 'staff' || from !== 'lost').flatMap((from) =>
    CORRECTED_PARCEL_ENDS.filter((to) => to !== from).map((to) => [source, from, to] as const),
  ),
);

describe('the figures of an order whose parcel end is corrected', { timeout: TEST_TIMEOUT_MS }, () => {
  let buyers = 0;

  const sentByItsOwnBuyer = async (variantId: string) => {
    const made = await kit.sentAndHeard(variantId, 2);
    const phone = `+21355590${String((buyers += 1)).padStart(4, '0')}`;
    await kit.sql('UPDATE cod_order SET "phoneE164" = $2 WHERE id = $1', [made.order.codOrderId, phone]);
    return { ...made, phone };
  };
  const end = async ({ parcelId, order }: Sent, how: ParcelEnd, source: Source) => {
    if (how === 'lost') await kit.markLost(parcelId);
    else if (source === 'staff') await kit.hear(parcelId, how, { source, actorId: 1 });
    else await kit.hear(parcelId, how, { rawStatus: `raw-${how}` });
    await kit.consume(order);
  };
  const correct = async ({ parcelId, order }: Sent, to: CorrectedParcelEnd) => {
    await kit.sql(`UPDATE parcel SET "lastReportedAt" = now() - interval '60 days' WHERE id = $1`, [parcelId]);
    const lostAt = to === 'lost' ? { lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) } : {};
    await kit.correctEnd(order, to, { reason: 'The report is wrong', ...lostAt });
    await kit.consume(order);
  };
  const sampleOf = async ({ storeId }: ConfirmedOrder, phone: string) => {
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const scope = await dispatching.api().scopeOf(kit.a());
    const query = { since: new Date(0), limit: 200 };
    const samples = await suite.app.get(OrderSamples).recent(asOperationContext(ctx), scope, toStoreId(storeId), query);
    const found = samples.find(({ phoneE164 }) => phoneE164 === phone);
    return { status: found?.status, isLost: found?.lostAt !== null };
  };
  const figuresAfter = async (variantId: string, work: (made: Sent) => Promise<void>) => {
    const [level, atCarrier] = [await kit.levelOf(variantId), await kit.atCarrier()];
    const made = await sentByItsOwnBuyer(variantId);
    await work(made);
    const stats = await suite.app.get(BuyerOrders).statsOf(await dispatching.api().scopeOf(kit.a()), made.phone);
    const now = await kit.levelOf(variantId);
    return {
      spent: stats?.spent,
      delivered: stats?.deliveredCount,
      returned: stats?.returnedCount,
      inProgress: stats?.inProgressCount,
      sample: await sampleOf(made.order, made.phone),
      atCarrier: (await kit.atCarrier()) - atCarrier,
      onHand: now.onHand - level.onHand,
    };
  };

  it.each(CASES)('said by %s: %s, corrected to %s, counts like one that only did that', async (source, from, to) => {
    const { variantId } = await kit.counted(`${source} ${from} ${to}`);

    const straight = await figuresAfter(variantId, async (made) => {
      if (to !== 'on_the_way') await end(made, to, 'staff');
    });
    const corrected = await figuresAfter(variantId, async (made) => {
      await end(made, from, source);
      await correct(made, to);
    });

    expect(corrected).toEqual(straight);
    expect(corrected.spent === 0).toBe(to !== 'delivered');
    expect(corrected.atCarrier).toBe(to === 'on_the_way' || to === 'returned' ? 2 : 0);
    await kit.expectBooksToAgree(variantId);
  });
});
