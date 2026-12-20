import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type CustomerExportQuery,
  customerFilterOf,
  type CustomerFilterQuery,
  type CustomerListPage,
  type CustomerListQuery,
  CUSTOMERS_EXPORT_MAX,
  CUSTOMERS_TIME_ZONE,
} from '@cod/shared';
import { CUSTOMERS_EXPORT_COLUMNS, customerExportRowOf } from '../domain/customer-export';
import {
  banAuthorityOf,
  type CustomerCaller,
  reachStoresOf,
  requireGranted,
  seesPhones,
  seesStanding,
} from '../domain/customer-reach';
import { type CustomerQuery, type CustomerSight, listItemOf, searchOf } from '../domain/customer-record';
import { CustomerPhoneSearchForbiddenError, CustomerStandingForbiddenError } from '../domain/errors';
import { dayRangeIn } from '../domain/local-day';
import { visibleRecords } from './customer-access';
import type { BuyerBanPort, BuyerOrdersPort } from './ports/customer-projection.port';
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
  /** Spam's ban rule, which decides who may learn a standing (D4718). */
  readonly bans: Pick<BuyerBanPort, 'mayBan'>;
  /** The contact a store-limited caller sees (D4722). */
  readonly orders: Pick<BuyerOrdersPort, 'contactsOf'>;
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
 * masked unless it may see phones, and a phone search refused when it may not. The ban standing and the Blocked
 * filter only for a caller who may learn standings (D4718). Counters stay business-wide.
 */
export class CustomerListService {
  constructor(private readonly ports: CustomerListPorts) {}

  /**
   * One offset page, with the total.
   * @throws CustomersForbiddenError, CustomerPhoneSearchForbiddenError, CustomerStandingForbiddenError
   */
  async list(caller: CustomerCaller, query: CustomerListQuery): Promise<CustomerListPage> {
    const { page, limit } = query;
    const sees = this.sightOf(caller);
    const { rows, total } = await this.ports.customers.page(
      caller.scope,
      this.queryOf(caller, query, sees),
      (page - 1) * limit,
      limit,
    );
    const visible = await visibleRecords(this.ports.orders, caller, rows);
    return { items: visible.map((row) => listItemOf(row, sees)), total, page, limit, standingVisible: sees.standing };
  }

  /**
   * Every match up to {@link CUSTOMERS_EXPORT_MAX}, the same filter and masking as the list, and one activity row
   * naming only the count. @throws as {@link list}
   */
  async export(caller: CustomerCaller, query: CustomerExportQuery): Promise<CustomerExport> {
    const sees = this.sightOf(caller);
    const { rows, total } = await this.ports.customers.page(
      caller.scope,
      this.queryOf(caller, query, sees),
      0,
      CUSTOMERS_EXPORT_MAX,
    );
    const truncated = total > rows.length;
    const visible = await visibleRecords(this.ports.orders, caller, rows);
    const cells = visible.map((row) => customerExportRowOf(row, sees));
    const file = await this.ports.files.write(query.format, CUSTOMERS_EXPORT_COLUMNS, cells);
    // Recorded once the file exists, so a failed write never logs an export.
    await this.ports.activity.record(caller.scope, {
      action: ACTIVITY_ACTIONS.CUSTOMERS_EXPORTED,
      entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER_EXPORT,
      entityId: caller.scope.businessId,
      summary: `Customers export: ${String(rows.length)} rows`,
      diff: { rowCount: rows.length, truncated },
    });
    return { file, rowCount: rows.length, truncated };
  }

  private sightOf(caller: CustomerCaller): CustomerSight {
    const mayBan = this.ports.bans.mayBan(banAuthorityOf(caller.reach));
    return { phone: seesPhones(caller.reach), standing: seesStanding(caller.reach, mayBan) };
  }

  private queryOf(caller: CustomerCaller, query: CustomerFilterQuery, sees: CustomerSight): CustomerQuery {
    const { reach } = caller;
    const reachStores = reachStoresOf(reach, reach.view);
    if (query.storeId !== undefined) requireGranted(reach.view, query.storeId);
    const { search, lastOrderFrom, lastOrderTo, ...filter } = customerFilterOf(query);
    const searched = searchOf(search);
    if (searched.phoneDigits !== null && !sees.phone) throw new CustomerPhoneSearchForbiddenError();
    if (filter.banned === true && !sees.standing) throw new CustomerStandingForbiddenError();
    const lastOrder = dayRangeIn(lastOrderFrom, lastOrderTo, CUSTOMERS_TIME_ZONE);
    return { filter, lastOrder, reachStores, ...searched, sort: query.sort, order: query.order };
  }
}
