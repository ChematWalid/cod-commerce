import type { TenantScope } from '@cod/shared';
import type { QuantityBreaks } from '../../domain/upsell/candidates';

/** The offers that change a product's price by quantity, on its store (D4304); read-only. */
export interface QuantityTierSource {
  breaksOf(scope: TenantScope, storeId: string, productId: string): Promise<QuantityBreaks>;
}
