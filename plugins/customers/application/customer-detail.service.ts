import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  CUSTOMER_STATUS_GROUPS,
  type CustomerDetailQuery,
  type CustomerDetailView,
  type CustomerNoteBody,
  type CustomerNoteView,
  CUSTOMERS_PAGE_DEFAULT,
  UNSHIPPED_STATES,
} from '@cod/shared';
import { detailOf, type CustomerOrderParts, foundParcelsOf, orderPageOf } from '../domain/customer-detail';
import {
  banAuthorityOf,
  type CustomerCaller,
  mayBlockOf,
  mayEditNoteOf,
  seesPhones,
  seesStanding,
} from '../domain/customer-reach';
import type { CustomerRecord } from '../domain/customer-record';
import { CustomerNotFoundError } from '../domain/errors';
import { customerWithin, visibleRecords } from './customer-access';
import type { BuyerBanPort, BuyerOrdersPort, CustomerTransactions } from './ports/customer-projection.port';
import type {
  CustomerActivityPort,
  CustomerReadStore,
  OrderCancellerPort,
  OrderReachPort,
} from './ports/customers-api.port';

/** What the detail and the note read and write through. */
export interface CustomerDetailPorts {
  readonly customers: CustomerReadStore;
  readonly orders: Pick<BuyerOrdersPort, 'ordersOf' | 'addressesOf' | 'contactsOf' | 'paidForParcelsOf'>;
  readonly reach: OrderReachPort;
  readonly cancels: Pick<OrderCancellerPort, 'cancelStoresOf' | 'cancelPolicyOf'>;
  readonly transactions: CustomerTransactions;
  readonly activity: CustomerActivityPort;
  /** Spam's ban rule: who may block, and so learn the standing (D4704, D4718). */
  readonly bans: Pick<BuyerBanPort, 'mayBan'>;
}

/**
 * A customer's page and internal note (D4703, D4710): only a customer who ordered in a store where the caller holds
 * the key (`orders.customers.view` to read, `.manage` to write; 404 otherwise, another business's alike). KPIs are
 * the business-wide counters; the order tables and addresses only read orders within the caller's order reach.
 */
export class CustomerDetailService {
  constructor(private readonly ports: CustomerDetailPorts) {}

  /** The detail of customer `id`. @throws CustomerNotFoundError, CustomersForbiddenError */
  async detail(caller: CustomerCaller, id: string, query: CustomerDetailQuery): Promise<CustomerDetailView> {
    const found = await customerWithin(this.ports.customers, caller, id, caller.reach.view);
    const [record = found] = await visibleRecords(this.ports.orders, caller, [found]);
    const stores = await this.ports.reach.fullStoresOf(caller.scope);
    const parts = await this.orderParts(caller, stores, record, query);
    const { reach } = caller;
    const mayBan = this.ports.bans.mayBan(banAuthorityOf(reach));
    const block = mayBlockOf(reach, mayBan, record.storeIds);
    const sees = {
      phone: seesPhones(reach),
      standing: seesStanding(reach, mayBan),
      block,
      editNote: mayEditNoteOf(reach, record.storeIds),
    };
    return detailOf(record, sees, { ...parts, block: block ? await this.blockCounts(caller, record) : null });
  }

  /** Sets the note and records the change (the field name, never the text). @throws CustomerNotFoundError */
  async writeNote(caller: CustomerCaller, id: string, body: CustomerNoteBody): Promise<CustomerNoteView> {
    await customerWithin(this.ports.customers, caller, id, caller.reach.manage);
    return this.ports.transactions.run(caller.scope, async (tx) => {
      if (!(await this.ports.customers.writeNote(tx, id, body.internalNote))) throw new CustomerNotFoundError();
      await this.ports.activity.record(tx, {
        action: ACTIVITY_ACTIONS.CUSTOMER_NOTE_UPDATED,
        entityType: ACTIVITY_ENTITY_TYPES.CUSTOMER,
        entityId: id,
        summary: 'Customer note updated',
        diff: { changedFields: ['internalNote'] },
      });
      return { id, internalNote: body.internalNote };
    });
  }

  /** The block dialog's counts (D4705): unshipped orders business-wide, and those in the caller's cancel reach. */
  private async blockCounts(caller: CustomerCaller, record: CustomerRecord): Promise<CustomerDetailView['block']> {
    const { scope, reach } = caller;
    const cancelStores = await this.ports.cancels.cancelStoresOf(scope);
    const unshipped = { offset: 0, limit: 1, states: UNSHIPPED_STATES };
    const [placed, cancellable] = await Promise.all([
      this.ports.orders.ordersOf(scope, reach.businessStores, record.phoneE164, unshipped),
      this.ports.orders.ordersOf(scope, cancelStores, record.phoneE164, unshipped),
    ]);
    const policy = await this.ports.cancels.cancelPolicyOf(scope);
    return { ordersPlaced: placed.total, cancellable: cancellable.total, ...policy };
  }

  private async orderParts(
    caller: CustomerCaller,
    stores: readonly string[],
    record: CustomerRecord,
    query: CustomerDetailQuery,
  ): Promise<Omit<CustomerOrderParts, 'block'>> {
    const { scope } = caller;
    const { ordersPage: page, ordersLimit: limit } = query;
    const phone = record.phoneE164;
    const inProgress = { offset: 0, limit: CUSTOMERS_PAGE_DEFAULT, states: CUSTOMER_STATUS_GROUPS.inProgress };
    const [current, all, addresses, paid] = await Promise.all([
      this.ports.orders.ordersOf(scope, stores, phone, inProgress),
      this.ports.orders.ordersOf(scope, stores, phone, { offset: (page - 1) * limit, limit }),
      this.ports.orders.addressesOf(scope, stores, phone),
      this.ports.orders.paidForParcelsOf(scope, phone),
    ]);
    return {
      ...{ inProgress: orderPageOf(current), orders: { ...orderPageOf(all), page, limit }, addresses },
      foundParcels: foundParcelsOf(paid, stores),
    };
  }
}
