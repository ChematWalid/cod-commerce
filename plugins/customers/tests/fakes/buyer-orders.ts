import type { TenantScope } from '@cod/shared';
import type { BuyerOrdersPort } from '../../application/ports/customer-projection.port';
import type { BuyerAddress, BuyerOrder } from '../../domain/customer-row';

/** An order the fake reader holds: whose, which buyer, and where it ships. */
export interface FakeBuyerOrder extends BuyerOrder {
  readonly businessId: string;
  readonly phone: string;
  readonly name: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
  readonly isForFoundParcel?: boolean;
}

let next = 0;

/** An order of `phone` in `storeId`, Pending by default; `overrides` wins. */
export function aBuyerOrder(
  businessId: string,
  storeId: string,
  phone: string,
  overrides: Partial<FakeBuyerOrder> = {},
): FakeBuyerOrder {
  next += 1;
  return {
    id: String(8_800_000 + next),
    businessId,
    storeId,
    phone,
    orderNumber: `#${String(next)}`,
    status: 'Pending',
    createdAt: new Date(Date.UTC(2026, 11, 1, 0, next)),
    itemCount: 1,
    total: 2500,
    name: 'Amina',
    wilayaCode: '16',
    communeOns: 1601,
    deliveryType: 'home',
    ...overrides,
  };
}

const keyOf = (address: BuyerAddress): string =>
  `${address.wilayaCode}:${String(address.communeOns)}:${address.deliveryType}`;

/**
 * Order-intake's buyer reader over `orders`, newest first: it honours the business, the store list and the states it is
 * given, as the SQL reader does, so a test sees which stores the use case asked for.
 */
export function buyerOrdersFake(orders: FakeBuyerOrder[]): BuyerOrdersPort {
  const of = (scope: TenantScope, storeIds: readonly string[], phone: string) =>
    orders
      .filter((o) => o.businessId === scope.businessId && o.phone === phone && storeIds.includes(o.storeId))
      .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  const viewOf = (order: FakeBuyerOrder): BuyerOrder => {
    const { id, storeId, orderNumber, status, createdAt, itemCount, total, collected, isPartlyAccepted } = order;
    return {
      ...{ id, storeId, orderNumber, status, createdAt, itemCount, total },
      ...(collected === undefined ? {} : { collected }),
      ...(isPartlyAccepted === undefined ? {} : { isPartlyAccepted }),
    };
  };
  return {
    statsOf: () => Promise.resolve(null),
    phoneOf: (scope, id) =>
      Promise.resolve(orders.find((o) => o.id === id && o.businessId === scope.businessId)?.phone ?? null),
    phonesAfter: () => Promise.resolve([]),
    contactsOf(scope, storeIds, phones) {
      const contacts = phones.flatMap((phone) => {
        const [latest] = of(scope, storeIds, phone);
        if (latest === undefined) return [];
        const { name, wilayaCode, communeOns } = latest;
        return [{ phoneE164: phone, name, wilayaCode, communeOns }];
      });
      return Promise.resolve(contacts);
    },
    madeForParcelsOf: (scope, storeIds, phone, states) =>
      Promise.resolve(
        of(scope, storeIds, phone).filter((o) => o.isForFoundParcel === true && states.includes(o.status)),
      ),
    paidForParcelsOf: (scope, phone) =>
      Promise.resolve(
        orders
          .filter((o) => o.businessId === scope.businessId && o.phone === phone && o.isForFoundParcel === true)
          .map(({ id, storeId, orderNumber, collected = 0 }) => ({ id, storeId, orderNumber, collected }))
          .filter(({ collected }) => collected > 0),
      ),
    ordersOf(scope, storeIds, phone, query) {
      const placed = of(scope, storeIds, phone).filter((o) => o.isForFoundParcel !== true);
      const matching = placed.filter((o) => query.states?.includes(o.status) ?? true);
      const items = matching.slice(query.offset, query.offset + query.limit).map(viewOf);
      return Promise.resolve({ items, total: matching.length });
    },
    addressesOf(scope, storeIds, phone) {
      const counts = new Map<string, BuyerAddress>();
      for (const { wilayaCode, communeOns, deliveryType } of of(scope, storeIds, phone)) {
        const address = { wilayaCode, communeOns, deliveryType, count: 1 };
        const seen = counts.get(keyOf(address));
        counts.set(keyOf(address), seen === undefined ? address : { ...seen, count: seen.count + 1 });
      }
      return Promise.resolve([...counts.values()].sort((left, right) => right.count - left.count));
    },
  };
}
