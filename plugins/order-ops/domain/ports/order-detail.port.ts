import type {
  Attribution,
  OrderChannel,
  OrderDetailLinkedOrder,
  PlaceName,
  SpamBlockReason,
  TenantScope,
} from '@cod/shared';

/** What the catalogue calls a variant. */
export interface VariantName {
  readonly name: string;
  readonly sku: string;
}

/** Names order lines from the catalogue, on the order's store channel. */
export interface VariantNames {
  /** The names of the variants the catalogue still holds; a deleted variant is absent. */
  namesOf(
    scope: TenantScope,
    storeId: string,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, VariantName>>;
  packsAmong(scope: TenantScope, storeId: string, productIds: readonly string[]): Promise<ReadonlySet<string>>;
}

/** Names a commune from the geo directory. */
export interface CommuneNames {
  /** The commune's name; null when the wilaya or commune code is not in the directory. */
  nameOf(wilayaCode: string, communeOns: string): Promise<PlaceName | null>;
}

/** Where an order came from, as the `cod_order` row records it. */
export interface OrderSource {
  readonly channel: OrderChannel;
  readonly source: string;
  readonly attribution: Attribution | null;
  /** The phone is hidden (quota, P9.S1). */
  readonly isMasked: boolean;
}

/** Reads where an order came from (D4306). */
export interface OrderSourceReader {
  sourceOf(scope: TenantScope, codOrderId: string): Promise<OrderSource | null>;
}

/** A manual discount row (D4303); `actorId` is the administrator who added it. */
export interface ManualDiscountRow {
  readonly id: string;
  readonly amount: number;
  readonly note: string;
  readonly actorId: number;
  readonly createdAt: Date;
}

/** An order as its child tables index it: within the business, by store then order. */
export interface OrderKey {
  readonly id: string;
  readonly storeId: string;
}

/** Lists an order's manual discounts, oldest first. */
export interface ManualDiscountLister {
  listOf(scope: TenantScope, order: OrderKey): Promise<readonly ManualDiscountRow[]>;
}

/** An order's reclaim state beside its assignee (D4403, D4415). */
export interface OrderAssignmentState {
  /** Null only for an order never assigned nor unassigned by hand. */
  readonly assignedAt: Date | null;
  readonly hops: number;
  readonly flagged: boolean;
}

/** Reads {@link OrderAssignmentState} from the `cod_order` row (intake's, D4100). */
export interface OrderAssignmentStates {
  /** Null for another business's or an unknown order. */
  stateOf(scope: TenantScope, codOrderId: string): Promise<OrderAssignmentState | null>;
}

/** Resolves administrator ids to display names. */
export interface AdministratorNames {
  /** The name of each administrator the platform still holds; an unknown id is absent. */
  namesOf(scope: TenantScope, ids: readonly number[]): Promise<ReadonlyMap<number, string>>;
}

/**
 * Finds an exchange that was delivered while its return could not reopen (P5.S3, R19). Returns registers it; until then
 * no order has one.
 */
export interface ExchangeConflicts {
  /** The other order of such an exchange of order `codOrderId`, the latest one; null for none. */
  conflictOf(scope: TenantScope, codOrderId: string): Promise<string | null>;
}

/** The orders made for an order's found parcels, oldest first. */
export interface MadeOrders {
  madeForParcelsOf(scope: TenantScope, codOrderId: string): Promise<readonly OrderDetailLinkedOrder[]>;
}

/** What another plugin sees behind `EXCHANGE_CONFLICT_REGISTRAR`. */
export interface ExchangeConflictRegistrar {
  /** @throws Error when one is already registered. */
  register(conflicts: ExchangeConflicts): void;
}

/**
 * A buyer phone's ban standing as the order pages show it (#525). The plugin that registers it decides every field,
 * from the viewer's grants: order-ops holds no ban rule (ADR 0017).
 */
export interface BuyerStandingView {
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
  /** The record the Ban button blocks; null when none exists or the viewer may not block. */
  readonly customerId: string | null;
  /** Whether the viewer may block this buyer now (false for one already banned). */
  readonly canBlock: boolean;
}

/**
 * The ban standing of buyer phones within the scope's business only (D4306, #525), for the orders list, the detail
 * page and its Ban button. Another plugin registers it (customers); until then nothing is registered and no standing
 * shows.
 */
export interface BanCapability {
  /** The standing of each of `phones` (E.164) the viewer may learn; a phone left out shows no standing. */
  standingsOf(scope: TenantScope, phones: readonly string[]): Promise<ReadonlyMap<string, BuyerStandingView>>;
}

/** What another plugin sees behind `BAN_CAPABILITY_REGISTRAR`. */
export interface BanCapabilityRegistrar {
  /** @throws Error when a capability is already registered. */
  register(capability: BanCapability): void;
}
