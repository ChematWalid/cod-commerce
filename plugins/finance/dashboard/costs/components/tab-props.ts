import type { StoreScope, UrlState } from '@cod/plugin-merchant-shell/shell-api';
import type { CostAccess } from '../model/access';
import type { CostsSearch } from '../model/costs-search';

export interface CostsTabProps extends UrlState<CostsSearch> {
  readonly scope: StoreScope | null;
  readonly access: CostAccess;
}
