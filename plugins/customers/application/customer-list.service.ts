import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type CustomerExportQuery,
  customerFilterOf,
  type CustomerFilterQuery,
  type CustomerListPage,
  type CustomerListQuery,
  CUSTOMERS_EXPORT_MAX,
} from '@cod/shared';
import { CUSTOMERS_EXPORT_COLUMNS, customerExportRowOf } from '../domain/customer-export';
import { type CustomerCaller, reachStoresOf, requireGranted, seesPhones } from '../domain/customer-reach';
import { type CustomerQuery, listItemOf, searchOf } from '../domain/customer-record';
import { CustomerPhoneSearchForbiddenError } from '../domain/errors';
import type {
  CustomerActivityPort,
  CustomerExportFile,
  CustomerExportFilesPort,
  CustomerReadStore,
} from './ports/customers-api.port';

/** What the list and export read and write through. */
export interface CustomerListPorts {
  readonly customers: CustomerReadStore;
  readonly activity: CustomerActivityPort;
  readonly files: CustomerExportFilesPort;
}

/** An export: its file, how many customers it holds, and whether the cap cut it (D4708). */
export interface CustomerExport {
  readonly file: CustomerExportFile;
  readonly rowCount: number;
  readonly truncated: boolean;
}

/**
 * The business-wide customers list and its CSV or xlsx export (D4703, D4708, D4710): only customers who ordered in a store
 * where the caller holds `orders.customers.view` (every customer for a caller granted on every store), the phone
 * masked unless it may see phones, and a phone search refused when it may not. Counters stay business-wide.
 */
export class CustomerListService {
  constructor(private readonly ports: CustomerListPorts) {}

  /** One offset page, with the total. @throws CustomersForbiddenError, CustomerPhoneSearchForbiddenError */
  async list(caller: CustomerCaller, query: CustomerListQuery): Promise<CustomerListPage> {
    const { page, limit } = query;
    const { rows, total } = await this.ports.customers.page(
      caller.scope,
      this.queryOf(caller, query),
      (page - 1) * limit,
      limit,
    );
    const seesPhone = seesPhones(caller.reach);
    return { items: rows.map((row) => listItemOf(row, seesPhone)), total, page, limit };
  }

  /**
   * Every match up to {@link CUSTOMERS_EXPORT_MAX}, the same filter and masking as the list, and one activity row
   * naming only the count. @throws CustomersForbiddenError, CustomerPhoneSearchForbiddenError
   */
  async export(caller: CustomerCaller, query: CustomerExportQuery): Promise<CustomerExport> {
    const { rows, total } = await this.ports.customers.page(
      caller.scope,
      this.queryOf(caller, query),
      0,
      CUSTOMERS_EXPORT_MAX,
    );
    const truncated = total > rows.length;
    await this.ports.activity.record(caller.scope, {
      action: ACTIVITY_ACTIONS.CUSTOMERS_EXPORTED,
      entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER_EXPORT,
      entityId: caller.scope.businessId,
      summary: `Customers export: ${String(rows.length)} rows`,
      diff: { rowCount: rows.length, truncated },
    });
    const seesPhone = seesPhones(caller.reach);
    const cells = rows.map((row) => customerExportRowOf(row, seesPhone));
    const file = await this.ports.files.write(query.format, CUSTOMERS_EXPORT_COLUMNS, cells);
    return { file, rowCount: rows.length, truncated };
  }

  private queryOf(caller: CustomerCaller, query: CustomerFilterQuery): CustomerQuery {
    const { reach } = caller;
    const reachStores = reachStoresOf(reach, reach.view);
    if (query.storeId !== undefined) requireGranted(reach.view, query.storeId);
    const { search, ...filter } = customerFilterOf(query);
    const searched = searchOf(search);
    if (searched.phoneDigits !== null && !seesPhones(reach)) throw new CustomerPhoneSearchForbiddenError();
    return { filter, reachStores, ...searched, sort: query.sort, order: query.order };
  }
}
