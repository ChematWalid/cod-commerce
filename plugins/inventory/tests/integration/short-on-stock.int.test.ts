import { DISPATCH_ROUTES } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { aQuotedDraft, quoteOf, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { dispatchStockKit } from '../../../order-ops/tests/integration/dispatch-stock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { soldOutKit } from './sold-out-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1017);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const sale = soldOutKit(dispatching);
const { recount } = dispatchStockKit(suite, orders, kit.port);

describe('goods that are short', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await stock.asOwnerOf(kit.a());
  });

  const countedAt = async (title: string, quantity: number, allowOutOfStockOrders = false) => {
    const product = await stock.productOf(title);
    await sale.save(product.productId, { settings: { allowOutOfStockOrders } });
    await stock.counted({ variantId: product.variantId, quantity });
    return product;
  };

  const twoOrdersOfFive = async (title: string, allowOutOfStockOrders: boolean) => {
    const { variantId } = await countedAt(title, 10, allowOutOfStockOrders);
    const placed = [await kit.ordered(variantId, 5), await kit.ordered(variantId, 5)] as const;
    const accountId = await dispatching.account('finds');
    for (const { codOrderId } of placed) await dispatching.choose(codOrderId, accountId);
    await recount(variantId, 5);
    return placed;
  };

  const refusedAhead = async (ids: readonly string[]) => {
    const answer = await dispatching.api().rest('POST', DISPATCH_ROUTES.preflight, { ids });
    expect(answer.status, answer.text).toBe(200);
    return answer.body['preflightFailures'];
  };

  it.each([
    ['stops orders when out', false],
    ['takes orders when out', true],
  ])('reports stockShort in the dispatch pre-check unless the product %s', async (rule, sellsWhenOut) => {
    const [first, second] = await twoOrdersOfFive(`Pre-checked, ${rule}`, sellsWhenOut);

    const before = await refusedAhead([first.codOrderId, second.codOrderId]);
    await kit.port.opened(kit.a(), first);
    const after = await refusedAhead([second.codOrderId]);
    const opening = await kit.port.open(kit.a(), second);

    const short = [{ codOrderId: second.codOrderId, reason: 'stockShort', detail: null }];
    expect(before).toEqual([]);
    expect(after).toEqual(sellsWhenOut ? [] : short);
    expect(opening.kind).toBe(sellsWhenOut ? 'opened' : 'refused');
  });

  it('two buyers racing for the last counted unit get one order', async () => {
    const { variantId } = await countedAt('Last counted unit', 1);
    const store = kit.storeOf(kit.a());
    const drafts = [];
    for (const phone of ['0555777011', '0555777012']) {
      drafts.push((await aQuotedDraft(suite.app, kit.a(), store, { variantId, quantity: 1, phone })).draft);
    }
    const deadlocks = async () =>
      (
        await kit.sql<{ n: number }>(
          'SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()',
        )
      )[0]?.n;
    const before = await deadlocks();

    const raced = await kit.whileHeld(
      'SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE',
      variantId,
      drafts.map((draft) => () => submit(suite.app, store.id, draft)),
    );

    const answers = raced.map((outcome) => (outcome.status === 'fulfilled' ? outcome.value : undefined));
    expect(answers.map((answer) => answer?.status).sort()).toEqual([201, 409]);
    const refused = answers.find((answer) => answer?.status === 409);
    expect(refused && quoteOf(refused).lineProblems).toEqual([{ variantId, reason: 'sold-out' }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 1, allocated: 1 });
    expect(await deadlocks()).toBe(before);
  });
});
