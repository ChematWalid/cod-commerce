import type { ProfitStoreParameters } from '@cod/shared';

export const PARAMETERS: ProfitStoreParameters = {
  business: '$1::bigint',
  from: '$2::timestamptz',
  before: '$3::timestamptz',
  store: '$4::bigint',
};
