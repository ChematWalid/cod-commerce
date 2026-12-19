import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import {
  type CodOrderState,
  type CustomFieldValues,
  type OrderActorKind,
  type ShippingPriceSource,
  type TenantScope,
  toStoreId,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { type ID, type RequestContext, TransactionalConnection } from '@vendure/core';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { searchTextOf } from '../domain/cod-order-record';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { type CodOrderEditItem, type CodOrderRow, editItemOf, type ReadModelScope } from '../domain/rows';
import { CodOrderEntity } from './cod-order.entity';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { PgOrderCounter } from './pg-order-counter';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';
import { VendureOrderWriter } from './vendure-order-writer';

/** The cancel an order enters; null on a projection clears it (a restore). */
export interface CodOrderCancel {
  readonly reasonId: string | null;
  readonly note: string | null;
  readonly source: OrderActorKind;
}

/** One state change of an order, as order-ops projects it onto `cod_order` (D4100). Absent fields are left alone. */
export interface CodOrderProjection {
  /** The Vendure order id. */
  readonly orderId: string;
  readonly to: CodOrderState;
  readonly at: Date;
  /** Written as given: the caller checks it is one of the business's custom statuses (`CustomStatusStore.find`). */
  readonly customStatusId?: string | null;
  /** `reasonId` is written as given: the caller checks it is one of the business's reasons (`CancelReasonStore.find`). */
  readonly cancel?: CodOrderCancel | null;
  readonly scheduledAt?: Date | null;
  /** Kept only on the first confirm: a row that has one keeps it. */
  readonly confirmedAt?: Date;
  readonly isSpam?: boolean;
}

/** What a projection found: the row and the status it left, or no row of the scope's business in the given stores. */
export type CodOrderProjectionOutcome =
  | {
      readonly kind: 'projected';
      readonly codOrderId: string;
      readonly storeId: string;
      readonly from: CodOrderState;
      readonly statusChanged: boolean;
      /** True when this projection kept the order's first confirm time (`order.confirmed` is written once). */
      readonly firstConfirm: boolean;
    }
  | { readonly kind: 'not-found' };

const NOT_FOUND: CodOrderProjectionOutcome = { kind: 'not-found' };

const CANCEL_CLEARED = { cancelReasonId: null, cancelNote: null, cancelSource: null } as const;

const cancelColumns = (cancel: CodOrderCancel | null): QueryDeepPartialEntity<CodOrderEntity> =>
  cancel === null
    ? CANCEL_CLEARED
    : { cancelReasonId: cancel.reasonId, cancelNote: cancel.note, cancelSource: cancel.source };

/** The plain fields `change` names; an absent one is left alone. */
function namedColumns({
  customStatusId,
  scheduledAt,
  isSpam,
}: CodOrderProjection): QueryDeepPartialEntity<CodOrderEntity> {
  return {
    ...(customStatusId === undefined ? {} : { customStatusId }),
    ...(scheduledAt === undefined ? {} : { scheduledAt }),
    ...(isSpam === undefined ? {} : { isSpam }),
  };
}

/**
 * The column changes of `change` on `row`: the status columns only when the status moves, `confirmedAt` only while the
 * row has none, the cancel when `change` names one (null clears it).
 */
export function projectionPatchOf(
  row: Pick<CodOrderEntity, 'status' | 'confirmedAt'>,
  change: CodOrderProjection,
): QueryDeepPartialEntity<CodOrderEntity> {
  const { to, at, cancel, confirmedAt } = change;
  const firstConfirm = confirmedAt !== undefined && row.confirmedAt === null;
  return {
    ...(row.status === to ? {} : { status: to, statusSince: at, lastStatusAt: at }),
    ...(cancel === undefined ? {} : cancelColumns(cancel)),
    ...(firstConfirm ? { confirmedAt } : {}),
    ...namedColumns(change),
  };
}

/**
 * The `cod_order` columns an order edit rewrites (D4310): the totals and offers the engine re-priced, the buyer and the
 * delivery as edited. `itemCount` and `searchText` follow from these and the lines.
 */
export type CodOrderEditFields = Pick<
  CodOrderRow,
  | 'total'
  | 'discountTotal'
  | 'hasDiscount'
  | 'offerIds'
  | 'appliedOffers'
  | 'buyerOrdersBefore'
  | 'wilayaCode'
  | 'communeOns'
  | 'deliveryType'
  | 'phoneE164'
  | 'customerName'
  | 'address'
  | 'buyerNote'
> & { readonly shippingPriceSource: ShippingPriceSource };

/** The column changes of an edit, named one by one so a wider object passed as `fields` writes nothing else. */
function editPatchOf(
  orderNumber: string | null,
  fields: CodOrderEditFields,
  items: readonly CodOrderEditItem[],
  productNames: readonly string[],
): QueryDeepPartialEntity<CodOrderEntity> {
  const { total, discountTotal, hasDiscount, buyerOrdersBefore, shippingPriceSource } = fields;
  const { wilayaCode, communeOns, deliveryType, phoneE164, customerName, address, buyerNote } = fields;
  return {
    total,
    discountTotal,
    hasDiscount,
    buyerOrdersBefore,
    shippingPriceSource,
    wilayaCode,
    communeOns,
    deliveryType,
    phoneE164,
    customerName,
    address,
    buyerNote,
    offerIds: [...fields.offerIds],
    appliedOffers: [...fields.appliedOffers],
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    searchText: searchTextOf({ orderNumber, customerName, phoneE164, productNames }),
  };
}

/**
 * Projects order-ops' state changes onto the `cod_order` read model (ADR 0009 §9, D4100) and moves the order between
 * the store's status counts, in the caller's transaction (or one of its own when the caller has none). The row is
 * locked first and the two counter rows in status order, so concurrent moves of one store cannot deadlock. That order
 * holds per projection only: a bulk caller projects one order per transaction, never several in one.
 */
@Injectable()
export class CodOrderProjector {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  // eslint-disable-next-line max-params -- the read model's one writer (D4310): rows, lines, counts, channels, guest
  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
    private readonly counter: PgOrderCounter,
    private readonly channels: TenancyStoreChannels,
    private readonly writer: VendureOrderWriter,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * Applies `change` to the business's order `change.orderId` when it belongs to one of `storeIds` (the caller's
   * reachable stores, from `tenantOf(ctx).storeIds` or its per-store permission set). A status equal to the current one
   * moves no count and keeps `statusSince`, so a repeated projection changes nothing; another business's or store's or
   * an unknown order is `not-found` and changes nothing.
   */
  async project(
    scope: RequestTenantScope,
    storeIds: readonly string[],
    change: CodOrderProjection,
  ): Promise<CodOrderProjectionOutcome> {
    if (storeIds.length === 0) return NOT_FOUND;
    return this.connection.withTransaction(scope.ctx, async (ctx) => {
      const tenant = new RequestTenantScope(ctx, scope.businessId);
      const row = await tenantQuery(tenant, this.orders, 'o')
        .andWhere('o.orderId = :orderId', { orderId: change.orderId })
        .andWhere('o.storeId IN (:...storeIds)', { storeIds: [...storeIds] })
        .setLock('pessimistic_write')
        .getOne();
      if (row === null) return NOT_FOUND;
      const storeId = String(row.storeId);
      const patch = projectionPatchOf(row, change);
      if (Object.keys(patch).length > 0) await this.orders.update(tenant, { id: row.id }, patch);
      const statusChanged = row.status !== change.to;
      if (statusChanged) {
        const counterScope = { businessId: scope.businessId, storeId: toStoreId(storeId) };
        await this.counter.move(asOperationContext(ctx), counterScope, row.status, change.to);
      }
      const firstConfirm = 'confirmedAt' in patch;
      return { kind: 'projected', codOrderId: row.id, storeId, from: row.status, statusChanged, firstConfirm };
    });
  }

  /**
   * Rewrites the business's order `codOrderId` after an edit (D4310): its totals, offers, buyer and delivery from
   * `fields`, and its lines replaced by `items` (lines left at quantity 0 on the Vendure order are not passed). Runs in
   * the caller's transaction (or one of its own) under the row lock and moves no status count. False when the business
   * has no such order; nothing is written then.
   */
  async applyEdit(
    scope: RequestTenantScope,
    codOrderId: string,
    fields: CodOrderEditFields,
    items: readonly CodOrderEditItem[],
  ): Promise<boolean> {
    return this.connection.withTransaction(scope.ctx, async (ctx) => {
      const tenant = new RequestTenantScope(ctx, scope.businessId);
      const row = await this.lockedRow(tenant, codOrderId);
      if (row === null) return false;
      const productNames = await this.writer.productNamesOf(asOperationContext(ctx), row.orderId);
      await this.orders.update(tenant, { id: row.id }, editPatchOf(row.orderNumber, fields, items, productNames));
      await this.items.delete(tenant, { codOrderId: row.id });
      for (const item of items) {
        await this.items.insert(tenant, {
          ...editItemOf(item),
          offerIds: [...item.offerIds],
          id: this.ids.next(),
          storeId: row.storeId,
          codOrderId: row.id,
        });
      }
      return true;
    });
  }

  /**
   * Moves the business's order `codOrderId` to the guest customer of `phoneE164` (one per business and phone, D3408,
   * ADR 0009 §7), created with the row's buyer name when new, and writes the phone and search words on the row. Run it
   * after {@link applyEdit} so a renamed buyer's guest carries the new name. `scope.ctx` must be on the order's store
   * channel: Vendure finds the order there only. Runs in the caller's transaction (or one of its own); false when the
   * business has no such order.
   */
  async relinkGuest(scope: RequestTenantScope, codOrderId: string, phoneE164: string): Promise<boolean> {
    return this.connection.withTransaction(scope.ctx, async (ctx) => {
      const tenant = new RequestTenantScope(ctx, scope.businessId);
      const row = await this.lockedRow(tenant, codOrderId);
      if (row === null) return false;
      const recipient = {
        name: row.customerName,
        phoneE164,
        provinceCode: row.wilayaCode,
        townOns: String(row.communeOns),
      };
      await this.writer.moveToGuest(asOperationContext(ctx), String(scope.businessId), row.orderId, recipient);
      const productNames = await this.writer.productNamesOf(asOperationContext(ctx), row.orderId);
      const searchText = searchTextOf({
        orderNumber: row.orderNumber,
        customerName: row.customerName,
        phoneE164,
        productNames,
      });
      await this.orders.update(tenant, { id: row.id }, { phoneE164, searchText });
      return true;
    });
  }

  /**
   * Replaces the custom field values of the business's order `codOrderId` (D4307; the caller validated them against the
   * business's fields). Runs in the caller's transaction; false when the business has no such order.
   */
  async setCustomFieldValues(scope: TenantScope, codOrderId: string, values: CustomFieldValues): Promise<boolean> {
    return (await this.orders.update(scope, { id: codOrderId }, { customFieldValues: values })) > 0;
  }

  /** The business's order `codOrderId`, locked for the transaction, or null. */
  private lockedRow(tenant: RequestTenantScope, codOrderId: string): Promise<CodOrderEntity | null> {
    return tenantQuery(tenant, this.orders, 'o')
      .andWhere('o.id = :codOrderId', { codOrderId })
      .setLock('pessimistic_write')
      .getOne();
  }

  /** The business and store of the order channel `channelId` (D4109), or null for a channel no store owns. */
  scopeOfOrderChannel(ctx: RequestContext, channelId: ID): Promise<ReadModelScope | null> {
    return this.channels.scopeOfChannel(asOperationContext(ctx), String(channelId));
  }
}
