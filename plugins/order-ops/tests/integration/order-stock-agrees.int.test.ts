import { OrderStockReader } from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { describe, expect, it } from 'vitest';
import { aTrackedVariant, aVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import type { DispatchOrder } from '../../application/dispatch/order-dispatch.port';
import { dispatchStockKit } from './dispatch-stock-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(1016, 'test-order-stock-agrees', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);
const { boughtAndGiftedUnitOf, cappedBesideRival, confirmedOf, orderOfOneUnitOf, recount } = dispatchStockKit(
  suite,
  kit,
  dispatch,
);

const a = () => suite.fixtures.a;
const counted = (name: string, stockOnHand: number) =>
  aTrackedVariant(suite.app, a().stores[0], name, { listPrice: 900, stockOnHand });
const sellWhenOut = (variantId: string) =>
  kit
    .http()
    .sql(
      'UPDATE product_variant SET "useGlobalOutOfStockThreshold" = false, "outOfStockThreshold" = -1000000 WHERE id = $1',
      [variantId],
    );

const recounted = async (name: string, onHand: number, sellsOn = false): Promise<DispatchOrder> => {
  const variantId = await counted(name, 5);
  const order = await confirmedOf(variantId, 3);
  if (sellsOn) await sellWhenOut(variantId);
  await recount(variantId, onHand);
  return order;
};

const STATES: readonly (readonly [state: string, canLeave: boolean, order: () => Promise<DispatchOrder>])[] = [
  ['held and on the shelf', true, () => recounted('Held', 3)],
  ['held, on a shelf counted lower', false, () => recounted('Counted lower', 2)],
  ['on an empty shelf, selling when out', true, () => recounted('Sells on', 0, true)],
  ['capped while a rival holds the unit', false, async () => (await cappedBesideRival('Capped')).capped],
  ['the rival that holds the unit', true, async () => (await cappedBesideRival('Rival')).rival],
  [
    'two lines of one product the shelf covers one by one but not together',
    false,
    async () => {
      const variantId = await counted('Two lines', 5);
      const order = await boughtAndGiftedUnitOf(variantId, '0550000701');
      await recount(variantId, 1);
      return order;
    },
  ],
  [
    'one product that sells when out and one that does not',
    false,
    async () => {
      const [sellsOn, stops] = [await counted('Mixed, sells on', 5), await counted('Mixed, stops', 5)];
      const order = await orderOfOneUnitOf([sellsOn, stops], '0550000702');
      await sellWhenOut(sellsOn);
      for (const variantId of [sellsOn, stops]) await recount(variantId, 0);
      return order;
    },
  ],
  ['uncounted', true, async () => confirmedOf(await aVariant(suite.app, a().stores[0], 'Not counted', 900), 3)],
  [
    'already sold by its own waiting fulfilment, on a shelf emptied since',
    true,
    async () => {
      const variantId = await counted('Sold by itself', 3);
      const order = await confirmedOf(variantId, 3);
      await dispatch.opened(a(), order);
      await recount(variantId, 0);
      return order;
    },
  ],
];

describe('the stock check before a dispatch and the dispatch itself', () => {
  it.each(STATES)('agree on an order %s', async (_state, canLeave, orderIn) => {
    const order = await orderIn();

    const lines = await dispatch.inTransaction(a(), (scope) =>
      suite.app.get(OrderStockReader).of(scope, [order.codOrderId]),
    );
    const opening = await dispatch.open(a(), order);

    expect(lines.every((line) => line.canLeave)).toBe(canLeave);
    expect(opening.kind).toBe(canLeave ? 'opened' : 'refused');
  });
});
