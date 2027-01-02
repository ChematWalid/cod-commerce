import type { MissingCostsPage, TenantScope } from '@cod/shared';
import type {
  CostReach,
  MissingCost,
  MissingCosts,
  MissingPackagingCost,
  MissingPackagingCosts,
} from '../domain/ports/order-costs.port';
import type { PageWindow } from '../domain/ports/stock-reads.port';
import { pageWithin } from './page-within';

export interface MissingCostsSight extends CostReach {
  readonly storeNames: ReadonlyMap<string, string>;
  readonly fillableStoreIds: ReadonlySet<string>;
}

const variantIdOf = ({ variantId }: MissingCost): string => variantId;

export class MissingCostsListService {
  constructor(
    private readonly goods: MissingCosts,
    private readonly packaging: MissingPackagingCosts,
  ) {}

  async page(scope: TenantScope, sight: MissingCostsSight, window: PageWindow<string>): Promise<MissingCostsPage> {
    const { storeNames, fillableStoreIds, ...reach } = sight;
    const { rows, pageInfo } = await pageWithin<MissingCost, string>(window, {
      read: (asked) => this.goods.newestFirst(scope, reach, asked),
      positionOf: variantIdOf,
      cursorOf: variantIdOf,
    });
    const shown = <Row extends MissingCost | MissingPackagingCost>(row: Row) => ({
      ...row,
      storeName: storeNames.get(row.storeId) ?? '',
      mayFill: fillableStoreIds.has(row.storeId),
    });
    const packagings = await this.packaging.all(scope, reach);
    return { items: rows.map(shown), packagings: packagings.map(shown), pageInfo };
  }
}
