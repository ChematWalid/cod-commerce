import type { TenantScope } from '@cod/shared';

/** Where a member holds `orders.view` (R3): every store of the business, or only the listed ones. */
export interface OrdersViewReach {
  readonly storeAccess: 'all' | 'some';
  readonly storeIds: readonly string[];
}

/**
 * A team member who can be handed orders (D4408). `active` = status active and not removed; `ordersView` is null when
 * none of the member's roles holds `orders.view`.
 */
export interface AssignableMember {
  readonly memberId: string;
  readonly administratorId: string;
  /** The display name, or null while the member has none. */
  readonly name: string | null;
  readonly active: boolean;
  readonly receivingOrders: boolean;
  readonly maxOpenOrders: number | null;
  readonly ordersView: OrdersViewReach | null;
}

/** The members of one business with an administrator; a member of another business is never listed. */
export interface AssignableMembers {
  list(scope: TenantScope): Promise<readonly AssignableMember[]>;
}
