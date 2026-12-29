import { PackOptionsConvergeService } from '@cod/plugin-catalog-packs';
import { RequestContextService } from '@vendure/core';
import { afterEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(923);
const kit = dispatchKit(suite, orderEditKit(suite));
const stock = stockApiKit(kit);
const goods = packGoodsKit(suite);

const setBusiness = (status: string): Promise<unknown> =>
  kit.api().sql('UPDATE business SET status = $1 WHERE id = $2', [status, suite.fixtures.a.businessId]);
const optionsOf = (packVariantId: string): Promise<unknown[]> =>
  kit.api().sql('SELECT "variantId" FROM catalog_pack_option WHERE "packVariantId" = $1', [packVariantId]);

describe('the packs of a business that comes back', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => setBusiness('active'));

  it('are ordered at once when their options were filled while it was suspended', async () => {
    // Arrange
    const [store] = suite.fixtures.a.stores;
    await stock.asOwnerOf(suite.fixtures.a);
    const mug = await stock.productOf('Mug', { price: 700 });
    const tray = await stock.productOf('Tray', { price: 900 });
    const pack = await stock.productOf('Mug and tray', { type: 'pack', price: 0 });
    const saved = await kit.api().rest('PUT', `/catalog/packs/${pack.productId}`, {
      packPricingMode: 'components_sum',
      packDiscountType: 'percent',
      packDiscountValue: 10,
      packVariantMode: 'per_component',
      packWeightMode: 'components_sum',
      components: [mug, tray].map(({ productId }) => ({ productId, quantity: 1 })),
    });
    expect(saved.status, saved.text).toBe(200);
    await kit.api().sql('DELETE FROM catalog_pack_option WHERE "packVariantId" = $1', [pack.variantId]);
    const platform = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    await setBusiness('suspended');

    // Act
    await suite.app.get(PackOptionsConvergeService).convergeAll(platform);
    const filled = await optionsOf(pack.variantId);
    await setBusiness('active');
    const id = await goods.place(store, [packLine(pack.variantId, [mug.variantId, tray.variantId])]);

    // Assert
    expect(filled).toHaveLength(2);
    expect((await goods.itemsOf(id))[0]?.components.map(({ variantId, listPrice }) => [variantId, listPrice])).toEqual([
      [mug.variantId, 700],
      [tray.variantId, 900],
    ]);
    await goods.expectStockMatchesUnits(id);
  });
});
