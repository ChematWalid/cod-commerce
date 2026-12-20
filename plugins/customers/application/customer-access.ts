import type { StoreId } from '@cod/shared';
import { type CustomerCaller, isWithin, reachStoresOf } from '../domain/customer-reach';
import { type CustomerRecord, withContacts } from '../domain/customer-record';
import { CustomerNotFoundError } from '../domain/errors';
import type { BuyerOrdersPort } from './ports/customer-projection.port';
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

/**
 * `records` as the caller may see them (D4722): a caller granted `orders.customers.view` on every store sees the rows
 * as they are; another sees each contact from the latest order in its granted stores. Counters stay business-wide.
 * shortcut: name search, name sort and the wilaya filter still read the row's business-wide contact; read the contact
 * per store if a store-limited team needs them exact.
 */
export async function visibleRecords(
  orders: Pick<BuyerOrdersPort, 'contactsOf'>,
  caller: CustomerCaller,
  records: readonly CustomerRecord[],
): Promise<readonly CustomerRecord[]> {
  const stores = reachStoresOf(caller.reach, caller.reach.view);
  if (stores === null || records.length === 0) return records;
  const contacts = await orders.contactsOf(
    caller.scope,
    stores,
    records.map((record) => record.phoneE164),
  );
  return withContacts(records, contacts);
}
