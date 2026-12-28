import { requestContextOf, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { cashToCollectOf, type DeliveryType, type ParcelInput, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type ProductVariant, ProductVariantService } from '@vendure/core';
import { In, IsNull, Not } from 'typeorm';
import { asOperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';
import { StoreChannelContexts } from './vendure/store-channel-contexts';

/** One line of an order as a parcel lists it. */
export interface CodOrderDispatchItem {
  readonly variantId: string;
  /** Null for a line recorded before its product was kept whose variant the store no longer has. */
  readonly productId: string | null;
  /** The variant's name today, in the store's language; null when the store no longer has the variant. */
  readonly label: string | null;
  readonly quantity: number;
}

/** The order an exchange gives back goods of, and whether it is still that order's latest exchange (D5310). */
export interface CodOrderExchangeLink {
  readonly originalId: string;
  readonly isCurrent: boolean;
  /** Its own goods after discounts, whole DZD, without delivery. */
  readonly goodsValue: number;
}

/** An order as a carrier is asked to carry it (#509): every buyer value is `cod_order`'s, edits included. */
export interface CodOrderForDispatch extends Pick<ParcelInput, 'recipient' | 'deliveryType' | 'collect'> {
  readonly id: string;
  /** The Vendure order id. */
  readonly orderId: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderStatus;
  readonly carrierAccountId: string | null;
  readonly assigneeId: string | null;
  readonly buyerNote: string | null;
  readonly createdAt: Date;
  /** Null for an order that is no exchange. */
  readonly exchange: CodOrderExchangeLink | null;
  readonly items: readonly CodOrderDispatchItem[];
}

/** The store an order is in and the member it is assigned to: what decides who reaches it. */
export interface CodOrderPlace {
  readonly id: string;
  readonly storeId: string;
  readonly assigneeId: string | null;
}

export type ExchangedOrder = Readonly<Record<'codOrderId' | 'storeId' | 'orderId', string>>;

/** What a line does not keep of its variant. */
export type VariantFacts = Pick<ProductVariant, 'name' | 'productId'>;

const deliveryTypeOf = (stored: string): DeliveryType => (stored === 'stopdesk' ? 'desk' : 'home');

/** What a line says of its variant: its product, and the name it has today. */
export const namedLineOf = (item: CodOrderItemEntity, variant: VariantFacts | undefined): CodOrderDispatchItem => ({
  variantId: item.variantId,
  productId: item.productId ?? (variant === undefined ? null : String(variant.productId)),
  label: variant?.name ?? null,
  quantity: item.quantity,
});

/** What an order's goods are worth: its lines after line offers, less its order-wide discounts; delivery aside. */
export const goodsValueOf = ({ discountTotal }: CodOrderEntity, lines: readonly CodOrderItemEntity[]): number =>
  lines.reduce((sum, { totalPrice }) => sum + totalPrice, -discountTotal);

const orderOf = (
  row: CodOrderEntity,
  items: readonly CodOrderDispatchItem[],
  exchange: CodOrderExchangeLink | null,
): CodOrderForDispatch => ({
  id: row.id,
  orderId: row.orderId,
  storeId: String(row.storeId),
  orderNumber: row.orderNumber,
  status: row.status,
  carrierAccountId: row.carrierAccountId,
  assigneeId: row.assigneeId,
  buyerNote: row.buyerNote,
  createdAt: row.createdAt,
  recipient: {
    name: row.customerName,
    phoneE164: row.phoneE164,
    wilayaCode: row.wilayaCode,
    communeOns: row.communeOns,
    address: row.address,
  },
  deliveryType: deliveryTypeOf(row.deliveryType),
  collect: cashToCollectOf(row),
  exchange,
  items,
});

/**
 * Reads what a dispatch sends to a carrier from `cod_order` and its lines, never from the Vendure order, whose address
 * and note an edit does not rewrite (#509). A line keeps no name, so its label is the catalogue's, read on the channel
 * of the order's own store: another business's variant is never named.
 */
@Injectable()
export class CodOrderDispatchReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly channels: TenancyStoreChannels,
    private readonly contexts: StoreChannelContexts,
    private readonly variants: ProductVariantService,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The business's orders among `ids` that belong to one of `storeIds` (the caller's reachable stores), by id, lines in
   * placement order; any other id is left out. The orders and their lines are one read each, the names one per store.
   * With `lock` the orders stay locked, by ascending id, for the rest of the caller's transaction (which it needs).
   */
  async findForDispatch(
    scope: TenantScope,
    storeIds: readonly string[],
    ids: readonly string[],
    { lock = false }: { readonly lock?: boolean } = {},
  ): Promise<readonly CodOrderForDispatch[]> {
    if (storeIds.length === 0 || ids.length === 0) return [];
    const rows = await this.orders.find(scope, {
      where: { id: In([...ids]), storeId: In([...storeIds]) },
      order: { id: 'ASC' },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    if (rows.length === 0) return [];
    const lines = await this.items.find(scope, {
      where: { codOrderId: In(rows.map((row) => row.id)) },
      order: { id: 'ASC' },
    });
    const variants = await this.variantsOf(scope, lines);
    const links = await this.exchangeLinksOf(scope, rows);
    return rows.map((row) => {
      const held = lines.filter((line) => line.codOrderId === row.id);
      const link = links.get(row.id);
      return orderOf(
        row,
        held.map((line) => namedLineOf(line, variants.get(`${String(line.storeId)}:${line.variantId}`))),
        link === undefined ? null : { ...link, goodsValue: goodsValueOf(row, held) },
      );
    });
  }

  /** The exchanges among `rows`, by id. An original keeps the id of its latest exchange only. */
  private async exchangeLinksOf(
    scope: TenantScope,
    rows: readonly CodOrderEntity[],
  ): Promise<ReadonlyMap<string, Omit<CodOrderExchangeLink, 'goodsValue'>>> {
    const exchanges = rows.flatMap(({ id, exchangeOfOrderId }) =>
      exchangeOfOrderId === null ? [] : [{ id, originalId: exchangeOfOrderId }],
    );
    if (exchanges.length === 0) return new Map();
    const originals = await this.orders.find(scope, {
      select: { id: true, exchangeSiblingOrderId: true },
      where: { id: In(exchanges.map(({ originalId }) => originalId)) },
    });
    const latestOf = new Map(originals.map((original) => [original.id, original.exchangeSiblingOrderId]));
    return new Map(
      exchanges.map(({ id, originalId }) => [id, { originalId, isCurrent: latestOf.get(originalId) === id }]),
    );
  }

  async originalsOf(scope: TenantScope, exchangeIds: readonly string[]): Promise<readonly ExchangedOrder[]> {
    const exchanges = await this.orders.find(scope, {
      select: { id: true, exchangeOfOrderId: true },
      where: { id: In([...exchangeIds]), exchangeOfOrderId: Not(IsNull()) },
    });
    if (exchanges.length === 0) return [];
    const originals = await this.orders.find(scope, {
      select: { id: true, storeId: true, orderId: true },
      where: { id: In(exchanges.map(({ exchangeOfOrderId }) => exchangeOfOrderId)) },
    });
    return originals.map(({ id, storeId, orderId }) => ({ codOrderId: id, storeId: String(storeId), orderId }));
  }

  /** Where the business's orders among `ids` in one of `storeIds` are; any other id is left out. No lock. */
  async placesOf(
    scope: TenantScope,
    storeIds: readonly string[],
    ids: readonly string[],
  ): Promise<readonly CodOrderPlace[]> {
    if (storeIds.length === 0 || ids.length === 0) return [];
    const rows = await this.orders.find(scope, {
      select: { id: true, storeId: true, assigneeId: true },
      where: { id: In([...ids]), storeId: In([...storeIds]) },
      order: { id: 'ASC' },
    });
    return rows.map(({ id, storeId, assigneeId }) => ({ id, storeId: String(storeId), assigneeId }));
  }

  /** The variants of `lines` by `<store id>:<variant id>`, each store's read on its own channel, deleted ones too. */
  async variantsOf(
    scope: TenantScope,
    lines: readonly CodOrderItemEntity[],
  ): Promise<ReadonlyMap<string, VariantFacts>> {
    if (lines.length === 0) return new Map();
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A dispatch reads its orders within a request or a job');
    const found = new Map<string, VariantFacts>();
    for (const { storeId, channelId } of await this.channels.storeChannelsOf(
      asOperationContext(ctx),
      String(scope.businessId),
    )) {
      const ids = new Set(lines.filter((line) => String(line.storeId) === storeId).map((line) => line.variantId));
      if (ids.size === 0) continue;
      const onStore = await this.contexts.onChannel(ctx, channelId);
      for (const variant of await this.variants.findByIds(onStore, [...ids])) {
        found.set(`${storeId}:${String(variant.id)}`, variant);
      }
    }
    return found;
  }
}
