import type { StoreId } from '@cod/shared';
import { type CustomerCaller, isWithin, reachStoresOf } from '../domain/customer-reach';
import type { CustomerRecord } from '../domain/customer-record';
import { CustomerNotFoundError } from '../domain/errors';
import type { CustomerReadStore } from './ports/customers-api.port';

/**
 * Customer `id` when it ordered in one of `granted` (every customer for a caller granted on every store, D4710).
 * @throws CustomerNotFoundError for another, an unknown or another business's customer; CustomersForbiddenError
 */
export async function customerWithin(
  customers: Pick<CustomerReadStore, 'findById'>,
  caller: CustomerCaller,
  id: string,
  granted: readonly StoreId[],
): Promise<CustomerRecord> {
  const stores = reachStoresOf(caller.reach, granted);
  const record = await customers.findById(caller.scope, id);
  if (record === null || !isWithin(stores, record.storeIds)) throw new CustomerNotFoundError();
  return record;
}
