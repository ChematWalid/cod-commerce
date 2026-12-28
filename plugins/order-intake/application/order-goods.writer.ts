import { OrderBuildRefusedError } from '../domain/errors';
import { componentsOf, type OrderGoods, packedVariantIdsOf } from '../domain/order-goods';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderComponentStore, PackedProductsPort } from '../domain/ports/order-goods.port';
import type { VendureGoods } from '../domain/ports/vendure-goods.port';
import { stockLinesOf } from '../domain/stock-lines';

export interface OrderGoodsPorts {
  readonly products: PackedProductsPort;
  readonly components: OrderComponentStore;
}

/** Records the products of an order's packs and has Vendure hold their stock, in the caller's transaction (D6728). */
export class OrderGoodsWriter {
  constructor(private readonly ports: OrderGoodsPorts) {}

  async write(ctx: OperationContext, goods: OrderGoods, vendure: VendureGoods): Promise<void> {
    const products = await this.ports.products.of(ctx, packedVariantIdsOf(goods));
    const components = componentsOf(goods, (variantId) => {
      const product = products.get(variantId);
      if (product === undefined) throw new OrderBuildRefusedError('packContents', `variant ${variantId} is gone`);
      return product;
    });
    await vendure.setContents(ctx, goods.orderId, stockLinesOf(components));
    await this.ports.components.insert(ctx, components);
  }
}
