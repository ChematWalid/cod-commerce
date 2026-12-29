import type { NewCodOrderItemComponent, PackedProducts } from '../order-goods';
import type { OperationContext } from './operation-context.port';

export interface PackedProductsPort {
  of(ctx: OperationContext, variantIds: readonly string[]): Promise<PackedProducts>;
}

export interface OrderComponentStore {
  insert(ctx: OperationContext, components: readonly NewCodOrderItemComponent[]): Promise<void>;
}
