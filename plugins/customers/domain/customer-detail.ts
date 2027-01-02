import {
  apiStatusOf,
  type CustomerAddressView,
  type CustomerDetailView,
  type CustomerOrderPage,
  type CustomerOrderView,
  kpisOf,
} from '@cod/shared';
import { type CustomerRecord, type CustomerSight, phoneFor } from './customer-record';
import type { BuyerOrder, BuyerOrderPage, PaidFoundParcel } from './customer-row';

/** The detail's parts read from orders: the tables and addresses within the viewer's order reach, the block counts. */
export interface CustomerOrderParts {
  readonly inProgress: CustomerOrderPage;
  readonly orders: CustomerDetailView['orders'];
  readonly addresses: readonly CustomerAddressView[];
  readonly block: CustomerDetailView['block'];
  readonly foundParcels: CustomerDetailView['foundParcels'];
}

const iso = (at: Date | null): string | null => at?.toISOString() ?? null;

/** An order row of the detail tables, its state in the API's lowercase status. */
export const orderViewOf = (order: BuyerOrder): CustomerOrderView => ({
  ...order,
  status: apiStatusOf(order.status),
  createdAt: order.createdAt.toISOString(),
});

/** A page of order rows. */
export const orderPageOf = (page: BuyerOrderPage): CustomerOrderPage => ({
  items: page.items.map(orderViewOf),
  total: page.total,
});

export function foundParcelsOf(
  paid: readonly PaidFoundParcel[],
  reachedStores: readonly string[],
): CustomerDetailView['foundParcels'] {
  if (paid.length === 0) return null;
  return {
    amount: paid.reduce((sum, { collected }) => sum + collected, 0),
    count: paid.length,
    orders: paid
      .filter(({ storeId }) => reachedStores.includes(storeId))
      .map(({ id, orderNumber }) => ({ id, orderNumber })),
  };
}

/** The ban columns of `record` as the API answers them. */
const standingOf = (record: CustomerRecord) => ({
  isBanned: record.isBanned,
  banReason: record.banReason,
  bannedAt: iso(record.bannedAt),
});

/**
 * The detail of `record` (D4703): KPIs from the business-wide counters, the phone as the viewer may see it, the
 * standing only for a viewer who may learn it (D4718).
 */
export function detailOf(
  record: CustomerRecord,
  sees: CustomerSight & { readonly block: boolean; readonly editNote: boolean },
  parts: CustomerOrderParts,
): CustomerDetailView {
  const seesPhone = sees.phone;
  return {
    id: record.id,
    name: record.name,
    phone: phoneFor(record.phoneE164, seesPhone),
    phoneVisible: seesPhone,
    wilayaCode: record.wilayaCode,
    communeOns: record.communeOns,
    firstOrderAt: iso(record.firstOrderAt),
    lastOrderAt: iso(record.lastOrderAt),
    kpis: kpisOf({ ...record, lastReturnedAt: iso(record.lastReturnedAt) }),
    internalNote: record.internalNote,
    ...(sees.standing ? standingOf(record) : {}),
    mayBlock: sees.block,
    mayEditNote: sees.editNote,
    ...parts,
  };
}
