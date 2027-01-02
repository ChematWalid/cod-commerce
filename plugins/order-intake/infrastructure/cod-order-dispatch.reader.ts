import { requestContextOf, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import {
  cashToCollectOf,
  type DeliveryType,
  linesAndPackedGoodsOf,
  type ParcelInput,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type ProductVariant, ProductVariantService } from '@vendure/core';
import { In, IsNull, Not } from 'typeorm';
import { type RefusedUnits, refusedUnitsOf } from '../domain/order-units';
import { asOperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { CodOrderItemComponentRepository } from './cod-order-item-component.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';
import { TenancyStoreChannels } from './tenancy-store-channels.adapter';
import { StoreChannelContexts } from './vendure/store-channel-contexts';

export interface CodOrderDispatchGoods extends RefusedUnits {
  readonly variantId: string;
  /** Null for a line recorded before its product was kept whose variant the store no longer has. */
  readonly productId: string | null;
  /** The variant's name when the line was written; today's on a line from before names were kept. */
  readonly label: string | null;
  readonly quantity: number;
}

export interface CodOrderDispatchItem extends CodOrderDispatchGoods {
  readonly id: string;
  readonly components: readonly CodOrderDispatchGoods[];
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
  readonly isForFoundParcel: boolean;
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

export type StoredGoods = Pick<CodOrderItemEntity, 'storeId' | 'variantId' | 'productId' | 'quantity'> &
  Partial<Pick<CodOrderItemEntity, 'variantName'>>;
type StoredUnits = StoredGoods & Pick<CodOrderItemEntity, 'acceptedQuantity'>;
type StoredLine = StoredUnits & Pick<CodOrderItemEntity, 'id'> & { readonly components: readonly StoredUnits[] };

/** The key of a variant in what `CodOrderDispatchReader.variantsOf` answers. */
export const variantKeyOf = ({ storeId, variantId }: Pick<StoredGoods, 'storeId' | 'variantId'>): string =>
  `${String(storeId)}:${variantId}`;

const deliveryTypeOf = (stored: string): DeliveryType => (stored === 'stopdesk' ? 'desk' : 'home');

export function namedGoodsOf(goods: StoredGoods, variants: ReadonlyMap<string, VariantFacts>): CodOrderDispatchGoods {
  const variant = variants.get(variantKeyOf(goods));
  return {
    variantId: goods.variantId,
    productId: goods.productId ?? (variant === undefined ? null : String(variant.productId)),
    label: goods.variantName ?? variant?.name ?? null,
    quantity: goods.quantity,
  };
}

const namedUnitsOf = (units: StoredUnits, variants: ReadonlyMap<string, VariantFacts>): CodOrderDispatchGoods => ({
  ...namedGoodsOf(units, variants),
  ...refusedUnitsOf(units),
});

const namedLineOf = (line: StoredLine, variants: ReadonlyMap<string, VariantFacts>): CodOrderDispatchItem => ({
  id: line.id,
  ...namedUnitsOf(line, variants),
  components: line.components.map((packed) => namedUnitsOf(packed, variants)),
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
  isForFoundParcel: row.foundParcelOfOrderId !== null,
  items,
});

/**
 * Reads what a dispatch sends to a carrier from `cod_order` and its lines, never from the Vendure order, whose address
 * and note an edit does not rewrite (#509). A line from before names were kept is named by the catalogue, on the channel
 * of the order's own store: another business's variant is never named.
 */
@Injectable()
export class CodOrderDispatchReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    repositories: TenantRepositoryFactory,
    private readonly channels: TenancyStoreChannels,
    private readonly contexts: StoreChannelContexts,
    private readonly variants: ProductVariantService,
    private readonly components: CodOrderItemComponentRepository,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The business's orders among `ids` that belong to one of `storeIds` (the caller's reachable stores), by id, lines in
   * placement order; any other id is left out. The orders, their lines and the products packed in them are one read
   * each, the names one per store. With `lock` the orders stay locked, by ascending id, for the rest of the caller's transaction (which it needs).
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
    const items = await this.items.find(scope, {
      where: { codOrderId: In(rows.map((row) => row.id)) },
      order: { id: 'ASC' },
    });
    const lines = await this.components.withComponents(scope, items);
    const variants = await this.variantsOf(scope, linesAndPackedGoodsOf<StoredGoods>(lines));
    const links = await this.exchangeLinksOf(scope, rows);
    return rows.map((row) => {
      const held = lines.filter((line) => line.codOrderId === row.id);
      const link = links.get(row.id);
      return orderOf(
        row,
        held.map((line) => namedLineOf(line, variants)),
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
    lines: readonly Pick<StoredGoods, 'storeId' | 'variantId'>[],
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
        found.set(variantKeyOf({ storeId, variantId: String(variant.id) }), variant);
      }
    }
    return found;
  }
}
