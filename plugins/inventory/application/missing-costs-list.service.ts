import type { MissingCostsPage, MissingCostView, TenantScope } from '@cod/shared';
import type { MissingCosts } from '../domain/ports/order-costs.port';
import type { PageWindow } from '../domain/ports/stock-reads.port';
import { pageWithin } from './page-within';

const variantIdOf = ({ variantId }: MissingCostView): string => variantId;

export class MissingCostsListService {
  constructor(private readonly costs: Pick<MissingCosts, 'newestFirst'>) {}

  async page(scope: TenantScope, storeIds: readonly string[], window: PageWindow<string>): Promise<MissingCostsPage> {
    const { rows: items, pageInfo } = await pageWithin<MissingCostView, string>(window, {
      read: (asked) => this.costs.newestFirst(scope, storeIds, asked),
      positionOf: variantIdOf,
      cursorOf: variantIdOf,
    });
    return { items, pageInfo };
  }
}
