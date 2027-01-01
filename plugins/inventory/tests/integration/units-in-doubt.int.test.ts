import type { PermissionKey, StockVariantView } from '@cod/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { UnitsInDoubtQuery } from '../../infrastructure/units-in-doubt.query';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(453);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);
const { settle, inDoubt } = parcelDoubtKit(suite, dispatching, kit);

const VIEW_STOCK: PermissionKey = 'inventory.stock.view';
const numberOf = async (order: ConfirmedOrder) => String((await dispatching.orderRowOf(order))['orderNumber']);

describe('the units a carrier may have, on the stock page (D6145)', { timeout: TEST_TIMEOUT_MS }, () => {
  const listed = async (variantId: string): Promise<StockVariantView | undefined> =>
    (await reads.listed()).find((variant) => variant.variantId === variantId);

  afterEach(() => stock.asOwnerOf(kit.a()));

  it('are told apart with their order, beside the shelf and the units at carriers, until someone answers', async () => {
    const { variantId, order, parcelId } = await inDoubt('Two in doubt');
    const sent = await kit.counted('Sent beside');
    await kit.handed(await kit.ordered(sent.variantId));

    const during = await listed(variantId);
    const ofSent = await listed(sent.variantId);
    await settle(order, { parcelId, answer: 'neverSent' });

    expect(during).toMatchObject({
      onHand: 3,
      atCarrier: 2,
      inDoubt: [{ units: 2, orderNumber: await numberOf(order) }],
    });
    expect(ofSent).not.toHaveProperty('inDoubt');
    expect(await listed(variantId)).not.toHaveProperty('inDoubt');
  });

  it('come with the answer of a count', async () => {
    const { itemId, order } = await inDoubt('Counted in doubt');

    const counted = await stock.adjust(itemId, { delta: -1, reason: 'stock_count' });

    expect(counted.body).toMatchObject({ onHand: 2, inDoubt: [{ units: 2, orderNumber: await numberOf(order) }] });
  });

  it.each([
    ['holds no order permission', []],
    ['sees assigned orders only', ['orders.view']],
  ] as const)('keep the order number from a member who %s', async (who, grants) => {
    const { variantId, order } = await inDoubt(`Hidden from one who ${who}`);
    await dispatching.api().asMember(kit.a(), [VIEW_STOCK, ...grants]);

    const answer = await reads.ask('/inventory');
    const seen = await listed(variantId);

    expect(seen?.inDoubt).toEqual([{ units: 2, orderNumber: null }]);
    expect(answer.text).not.toContain(await numberOf(order));
  });

  it('are never told to another business', async () => {
    const { variantId } = await inDoubt('Theirs');
    const query = suite.app.get(UnitsInDoubtQuery);
    const askedAs = async (business: ReturnType<typeof kit.a>) => {
      const scope = await dispatching.api().scopeOf(business);
      return query.ofVariants(scope, [kit.storeOf(kit.a()).id], [variantId]);
    };

    expect(await askedAs(kit.a())).toHaveLength(1);
    expect(await askedAs(kit.b())).toEqual([]);
  });
});
