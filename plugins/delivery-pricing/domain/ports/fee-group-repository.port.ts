import type { Snowflake, StoreId, TenantScope, WilayaCode } from '@cod/shared';
import type {
  CommuneRateRow,
  FeeGroupHeader,
  FeeGroupListQuery,
  FeeGroupPage,
  FeeGroupRecord,
  FeeGroupSettings,
  NewFeeGroup,
  WilayaRateRow,
} from '../fee-group';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/** The commune rows one merge writes: rows to insert or replace, and communes whose row goes. */
export interface CommuneRowsChange {
  readonly upserts: readonly CommuneRateRow[];
  readonly removals: readonly number[];
}

/** A group and its store. */
export interface FeeGroupRef {
  readonly id: Snowflake;
  readonly storeId: StoreId;
}

/** Which rows one quote reads: the group, the wilaya and, when not null, the commune of that wilaya. */
export interface QuoteRowsQuery {
  readonly groupId: Snowflake;
  readonly provinceCode: WilayaCode;
  readonly codeOns: number | null;
}

/** What one quote reads of a group: its header, the wilaya row and the commune row (`null` when absent). */
export interface QuoteRows {
  readonly group: FeeGroupHeader;
  readonly rate: WilayaRateRow | null;
  readonly communeRate: CommuneRateRow | null;
}

/**
 * The fee groups of one store and their wilaya and commune rows. Every call but {@link namingCarrier} is confined to
 * `(businessId, storeId)`:
 * a group of another business or another store of the same business is never read or written (ADR 0002). Every call
 * joins the transaction `ctx` carries.
 */
export interface FeeGroupRepositoryPort {
  list(ctx: OperationContext, scope: StoreScope, query: FeeGroupListQuery): Promise<FeeGroupPage>;
  count(ctx: OperationContext, scope: StoreScope): Promise<number>;
  find(ctx: OperationContext, scope: StoreScope, id: Snowflake): Promise<FeeGroupRecord | undefined>;
  /** The business's groups that name the carrier account, in every store, oldest first. */
  namingCarrier(ctx: OperationContext, scope: TenantScope, carrierId: Snowflake): Promise<readonly FeeGroupRef[]>;
  /** Whether the group is the store's; it holds the row `FOR SHARE` until the transaction ends (D3111). */
  share(ctx: OperationContext, scope: StoreScope, id: Snowflake): Promise<boolean>;
  /** The group's own row, locked `FOR UPDATE` until the transaction ends. */
  lock(ctx: OperationContext, scope: StoreScope, id: Snowflake): Promise<FeeGroupHeader | undefined>;
  /** The id of the store's seeded "Platform default prices" group, if it has one. */
  platformDefaultId(ctx: OperationContext, scope: StoreScope): Promise<Snowflake | undefined>;
  insert(ctx: OperationContext, scope: StoreScope, group: NewFeeGroup): Promise<Snowflake>;
  /**
   * Replaces the group's settings and writes each wilaya row given, inserting one the group lacks; commune rows stay.
   * Throws `DeliveryFeeGroupNotFoundError`, writing no wilaya row, when the group is not the store's.
   */
  update(
    ctx: OperationContext,
    scope: StoreScope,
    id: Snowflake,
    change: { readonly settings: FeeGroupSettings; readonly rates: readonly WilayaRateRow[] },
  ): Promise<void>;
  /** Deletes the group; its wilaya and commune rows go with it. */
  delete(ctx: OperationContext, scope: StoreScope, id: Snowflake): Promise<void>;
  /**
   * The rows a quote of the group reads for the wilaya and, when `codeOns` is not null, its commune of that wilaya;
   * `undefined` when the group is not the store's.
   */
  quoteRows(ctx: OperationContext, scope: StoreScope, query: QuoteRowsQuery): Promise<QuoteRows | undefined>;
  communeRows(
    ctx: OperationContext,
    scope: StoreScope,
    groupId: Snowflake,
    provinceCode: WilayaCode,
  ): Promise<readonly CommuneRateRow[]>;
  /**
   * Deletes the `removals` and the `upserts`' communes, inserts the `upserts`, and moves the group's `updatedAt`
   * forward, as any price write does; throws `DeliveryFeeGroupNotFoundError` when the group is not the store's.
   */
  writeCommuneRows(
    ctx: OperationContext,
    scope: StoreScope,
    groupId: Snowflake,
    change: CommuneRowsChange,
  ): Promise<void>;
}
