import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(924);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = exchangeKit(suite, orders, dispatching, returns);
const goods = packGoodsKit(suite);

describe('exchanging a delivered order for a pack', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => dispatching.api().asOwner(suite.fixtures.a));

  it('records the products of the pack on the new order and holds their stock', async () => {
    // Arrange
    const { codOrderId } = await returns.aDelivered(1);
    const { pack, red, cap } = await goods.aShirtAndCap(suite.fixtures.a.stores[0], 'Exchanged');

    // Act
    const exchange = await kit.exchange(codOrderId, undefined, [packLine(pack, [red, cap])]);

    // Assert
    expect((await goods.itemsOf(exchange.codOrderId)).flatMap(({ components }) => components)).toMatchObject([
      { variantId: red, quantity: 1, shareTotal: 1_600 },
      { variantId: cap, quantity: 1, shareTotal: 800 },
    ]);
    expect(await goods.stockOf(red)).toEqual({ onHand: 10, allocated: 1 });
    await goods.expectStockMatchesUnits(exchange.codOrderId);
  });
});
