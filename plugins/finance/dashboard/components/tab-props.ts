import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { SearchState } from '../hooks/use-finance-search';
import type { Access } from '../model/access';

export interface TabProps extends SearchState {
  readonly scope: StoreScope | null;
  readonly access: Access;
}
