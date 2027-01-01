import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { acceptanceKit } from '../../../returns/tests/integration/acceptance-kit';
import { InventoryTotalsReader } from '../../infrastructure/inventory-totals.reader';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(914);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const acceptance = acceptanceKit(dispatching);

describe('goods a buyer refused at the door (D6615)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => dispatching.api().asOwner(kit.a()));

  const atCarrierOf = async (variantId: string, business = kit.a()): Promise<number> => {
    const scope = await dispatching.api().scopeOf(business);
    const storeIds = business.stores.map(({ id }) => id);
    return (await suite.app.get(InventoryTotalsReader).atCarrierOf(scope, storeIds)).get(variantId) ?? 0;
  };
  const partlyAccepted = async (title: string) => {
    const { variantId } = await kit.counted(title);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 3);
    await kit.hear(parcelId, 'delivered');
    await kit.consume(order);
    await dispatching.api().asOwner(kit.a());
    const delivered = await atCarrierOf(variantId);
    const kept = await acceptance.keptOf(order.codOrderId, 2);
    const { refusedReturnId } = await acceptance.accepted(order.codOrderId, { kept, cash: 100 });
    return { order, variantId, delivered, returnId: refusedReturnId ?? '' };
  };

  it('are at the carrier until they are processed, in the list and in the totals', async () => {
    const before = await kit.atCarrier();
    const { order, variantId, delivered, returnId } = await partlyAccepted('One refused');

    const onTheWay = [await atCarrierOf(variantId), await kit.atCarrier()];
    await kit.process(order, returnId, { arrived: 1 });

    expect(delivered).toBe(0);
    expect(onTheWay).toEqual([1, before + 1]);
    expect([await atCarrierOf(variantId), await kit.atCarrier()]).toEqual([0, before]);
    expect(await kit.returnMovesOf(order)).toEqual([['return_restocked', 'in', 1]]);
    await kit.expectBooksToAgree(variantId);
  });

  it('stay there when they are missing from what came back', async () => {
    const { order, variantId, returnId } = await partlyAccepted('One refused and missing');

    await kit.process(order, returnId, { arrived: 0 });

    expect(await atCarrierOf(variantId)).toBe(1);
  });

  it('are not there once the acceptance is taken back, or when no parcel brings them', async () => {
    const undone = await partlyAccepted('Taken back');
    const { acceptanceId: seen } = await acceptance.formOf(undone.order.codOrderId);
    await acceptance.undo(undone.order.codOrderId, { seen, reason: 'Wrong order' });
    const byHand = await partlyAccepted('Brought by hand');
    await kit.sql('UPDATE return_record SET "parcelId" = NULL WHERE id = $1', [byHand.returnId]);

    expect([await atCarrierOf(undone.variantId), await atCarrierOf(byHand.variantId)]).toEqual([0, 0]);
  });

  it('are no business of another business', async () => {
    const { variantId } = await partlyAccepted('Only of A');

    expect(await atCarrierOf(variantId, kit.b())).toBe(0);
  });
});
