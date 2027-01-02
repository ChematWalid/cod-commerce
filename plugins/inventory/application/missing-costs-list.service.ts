import type { MissingCostsPage, TenantScope } from '@cod/shared';
import type {
  CostReach,
  MissingCost,
  MissingCosts,
  MissingPackagingCost,
  MissingPackagingCosts,
} from '../domain/ports/order-costs.port';
import type { PastStores } from '../domain/ports/past-stores.port';
import type { PageWindow } from '../domain/ports/stock-reads.port';
import { pageWithin } from './page-within';
import { rowStoreOf } from './row-store';

export type MissingCostsSight = CostReach & PastStores;

const variantIdOf = ({ variantId }: MissingCost): string => variantId;

export class MissingCostsListService {
  constructor(
    private readonly goods: MissingCosts,
    private readonly packaging: MissingPackagingCosts,
  ) {}

  async page(scope: TenantScope, sight: MissingCostsSight, window: PageWindow<string>): Promise<MissingCostsPage> {
    const reach = { storeIds: sight.storeIds, from: sight.from, before: sight.before };
    const { rows, pageInfo } = await pageWithin<MissingCost, string>(window, {
      read: (asked) => this.goods.newestFirst(scope, reach, asked),
      positionOf: variantIdOf,
      cursorOf: variantIdOf,
    });
    const shown = <Row extends MissingCost | MissingPackagingCost>(row: Row) => ({
      ...row,
      ...rowStoreOf(row.storeId, sight),
      mayFill: sight.changeableStoreIds.has(row.storeId),
    });
    const packagings = await this.packaging.all(scope, reach);
    return { items: rows.map(shown), packagings: packagings.map(shown), pageInfo };
  }
}
