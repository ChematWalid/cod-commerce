import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { aQuotedDraft, quoteOf, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { soldOutKit } from './sold-out-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(438);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { save } = soldOutKit(dispatching);
const buyers = orderProcessKit(suite);

const PRICE = 2_500;
const sizes = (...values: string[]) => [{ name: 'Size', values }];

describe('an old option in the cart of a buyer', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => stock.asOwnerOf(kit.a()));

  const store = () => kit.storeOf(kit.a());
  const orderedOf = (variantId: string) =>
    kit.sql<{ quantity: number; unitPrice: number }>(
      'SELECT quantity, "unitPrice" FROM cod_order_item WHERE "variantId" = $1',
      [variantId],
    );
  const changedBeforeTheOrder = async (variantId: string, change: () => Promise<unknown>) => {
    const { draft } = await aQuotedDraft(suite.app, kit.a(), store(), { variantId });
    await change();
    return submit(suite.app, store().id, draft);
  };
  const changedWhileOrdering = (variantId: string, change: () => Promise<unknown>) =>
    buyers.submitAround(store(), variantId, change);

  const MOMENTS = [
    ['before the order is sent', changedBeforeTheOrder],
    ['while the order is placed', changedWhileOrdering],
  ] as const;

  it.each(MOMENTS)(
    'is ordered as the same variant at its price when it became a new one %s',
    async (when, ordering) => {
      const { productId, variantId } = await stock.productOf(`Became, ${when}`, { price: PRICE });
      await stock.counted({ variantId, quantity: 5, price: 900 });
      const becomes = [{ variantId, optionValues: ['S'] }];

      const answer = await ordering(variantId, () => save(productId, { optionGroups: sizes('S', 'M'), becomes }));

      expect(answer.status, JSON.stringify(answer.body)).toBe(201);
      expect(await orderedOf(variantId)).toEqual([{ quantity: 1, unitPrice: PRICE }]);
      expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 1 });
    },
  );

  it.each(MOMENTS)('is refused and never ordered when it was removed %s', async (when, ordering) => {
    const { productId, idOf } = await stock.productOf(`Removed, ${when}`, { optionGroups: sizes('S', 'M') });

    const answer = await ordering(idOf('S'), () => save(productId, { optionGroups: sizes('M') }));

    expect(answer.status, JSON.stringify(answer.body)).toBe(409);
    expect(await orderedOf(idOf('S'))).toEqual([]);
  });

  it('is named as not available to the buyer whose cart still holds it', async () => {
    const { productId, idOf } = await stock.productOf('Named in the cart', { optionGroups: sizes('S', 'M') });
    const variantId = idOf('S');

    const answer = await changedBeforeTheOrder(variantId, () => save(productId, { optionGroups: sizes('M') }));

    expect(quoteOf(answer)).toMatchObject({
      ...{ available: false, quoteToken: null },
      lineProblems: [{ variantId, reason: 'not-available' }],
    });
  });
});
