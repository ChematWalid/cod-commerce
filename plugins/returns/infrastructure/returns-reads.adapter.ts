import { CarrierShipments } from '@cod/plugin-carriers';
import {
  CodOrderCursorInvalidError,
  CodOrderDispatchReader,
  type CodOrderForDispatch,
  CodOrderReturnsReader,
  codOrderScopeOf,
  CodOrderStoreRefusedError,
  encodeCodOrderCursor,
  listCallerOf,
} from '@cod/plugin-order-intake';
import { administratorIdOf } from '@cod/plugin-order-ops';
import {
  asOperationContext,
  PlatformStoreLookup,
  RequestTenantScope,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantOf,
  tenantQuery,
} from '@cod/plugin-tenancy';
import {
  type PackOfUnits,
  RETURN_ERROR_CODES as C,
  type ReturnResultLine,
  type ReturnRow,
  type ReturnRowItem,
  type TenantScope,
  goodsPlaceOf,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { In } from 'typeorm';
import { paidFirstOf, shortOf, withFound } from '../domain/arrived';
import { ReturnRefusalError } from '../domain/errors';
import type { ReturnKey, ReturnsReads, ReturnsSearch, ReturnsWindow } from '../domain/ports/returns-reads.port';
import { isCancellable } from '../domain/return-state';
import { codesOf } from '../domain/scanned-code';
import { ReturnRecordItemEntity } from './return-record-item.entity';
import { ReturnRecordLineEntity } from './return-record-line.entity';
import { ReturnRecordEntity } from './return-record.entity';
import { RegisteredReturnedStock } from './returned-stock.registry';
import {
  keysSelect,
  matchingSelect,
  type MatchSearch,
  type ReturnKeyRaw,
  type ReturnsSource,
} from './returns-list.query';

const COUNTED_ALIAS = 'counted';
/** Whose stores and rows are listed (D5305). */
const LIST_PERMISSIONS = { view: 'orders.returns.view', viewAll: 'orders.view-all' } as const;

const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);

const keyOf = (raw: ReturnKeyRaw): ReturnKey => ({
  id: raw.id,
  codOrderId: raw.codOrderId,
  storeId: raw.storeId,
  kind: raw.kind,
  openedAt: raw.openedAt.toISOString(),
  processedAt: raw.processedAt?.toISOString() ?? null,
  trackingNumber: raw.trackingNumber,
  carrierAccountId: raw.carrierAccountId,
  cancellable: isCancellable(raw, goodsPlaceOf(raw)),
  cursor: encodeCodOrderCursor({ at: raw.cursorAt, id: raw.id }),
});

function namedIn(order: CodOrderForDispatch, { itemId, componentId, variantId }: ReturnRecordItemEntity) {
  const line = order.items.find(({ id }) => id === itemId);
  if (line === undefined || componentId === null) return { label: line?.label ?? null, pack: null };
  const label = line.components.find((packed) => packed.variantId === variantId)?.label ?? null;
  return { label, pack: { variantId: line.variantId, label: line.label } };
}

function withUnitsOf(
  packs: ReturnRowItem['packs'],
  pack: PackOfUnits | null,
  quantity: number,
): ReturnRowItem['packs'] {
  if (pack === null) return packs;
  const isSame = ({ variantId }: PackOfUnits): boolean => variantId === pack.variantId;
  if (!packs.some(isSame)) return [...packs, { ...pack, quantity }];
  return packs.map((known) => (isSame(known) ? { ...known, quantity: known.quantity + quantity } : known));
}

function itemsOf(items: readonly ReturnRecordItemEntity[], order: CodOrderForDispatch): ReturnRowItem[] {
  const byVariant = new Map<string, ReturnRowItem>();
  for (const item of items) {
    const { productId, variantId, quantity } = item;
    const { label, pack } = namedIn(order, item);
    const known = byVariant.get(variantId);
    byVariant.set(variantId, {
      ...{ productId, variantId, label },
      packs: withUnitsOf(known?.packs ?? [], pack, quantity),
      quantity: (known?.quantity ?? 0) + quantity,
    });
  }
  return [...byVariant.values()];
}

type FoundUnits = ReadonlyMap<string, number>;

const NONE_FOUND: FoundUnits = new Map();

/** What a page reads beside its keys, each once. */
interface Details {
  readonly items: readonly ReturnRecordItemEntity[];
  readonly lines: readonly ReturnRecordLineEntity[];
  readonly orders: readonly CodOrderForDispatch[];
  readonly carriers: ReadonlyMap<string, ReturnRow['carrier']>;
  readonly found: ReadonlyMap<string, FoundUnits>;
}

function resultLineOf(
  { productId, variantId, restockQty, damagedQty, missingQty, isPaidFirst }: ReturnRecordLineEntity,
  expected: readonly ReturnRecordItemEntity[],
  found: FoundUnits,
): ReturnResultLine {
  const line = { productId, variantId, restockQty, damagedQty, missingQty };
  const counted = withFound({ ...line, isPaidFirst }, found);
  const short = shortOf(expected, counted);
  const paidFirst = paidFirstOf(expected, counted);
  return { ...line, ...(short && { short }), ...(paidFirst && { paidFirst }) };
}

function rowOf(key: ReturnKey, { items, lines, orders, carriers, found }: Details): ReturnRow {
  const { id, codOrderId, storeId, kind, openedAt, processedAt, trackingNumber, cancellable } = key;
  const order = orders.find(({ id }) => id === key.codOrderId);
  if (order === undefined) throw new Error(`Return ${key.id} has no order`);
  const { name, phoneE164, wilayaCode } = order.recipient;
  const expected = items.filter(({ returnId }) => returnId === key.id);
  const result = lines
    .filter(({ returnId }) => returnId === key.id)
    .map((line) => resultLineOf(line, expected, found.get(key.id) ?? NONE_FOUND));
  return {
    ...{ id, codOrderId, storeId, kind, openedAt, processedAt, trackingNumber, cancellable },
    carrier: carriers.get(key.carrierAccountId ?? '') ?? null,
    orderNumber: order.orderNumber,
    customerName: name,
    phoneE164,
    wilayaCode,
    items: itemsOf(expected, order),
    result: key.processedAt === null ? null : result,
  };
}

/**
 * {@link ReturnsReads} within the orders list's reach, asked with `orders.returns.view`: a store where the member holds
 * it, and only their own orders there without `orders.view-all` (D5305).
 */
@Injectable()
export class ReturnsReadsAdapter implements ReturnsReads<RequestContext> {
  private readonly records: TenantRepository<ReturnRecordEntity>;
  private readonly items: TenantRepository<ReturnRecordItemEntity>;
  private readonly lines: TenantRepository<ReturnRecordLineEntity>;

  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    repositories: TenantRepositoryFactory,
    private readonly lookup: PlatformStoreLookup,
    private readonly administrators: AdministratorService,
    private readonly details: CodOrderDispatchReader,
    private readonly orders: CodOrderReturnsReader,
    private readonly shipments: CarrierShipments,
    private readonly stock: RegisteredReturnedStock,
  ) {
    this.records = repositories.for(ReturnRecordEntity);
    this.items = repositories.for(ReturnRecordItemEntity);
    this.lines = repositories.for(ReturnRecordLineEntity);
  }

  async find(ctx: RequestContext, search: ReturnsSearch, window: ReturnsWindow): Promise<readonly ReturnKey[]> {
    const source = await this.sourceOf(ctx, search.storeIds);
    if (source === null) return [];
    const named = await this.named(source.scope, search);
    if (named.orderIds?.length === 0) return [];
    const raws = await this.selected(source, named, window);
    const keys = raws.map(keyOf);
    return window.before === undefined ? keys : keys.reverse();
  }

  /** The matching ids, read no further than the cap, counted in an outer select (intake's bounded count). */
  async count(ctx: RequestContext, search: ReturnsSearch, cap: number): Promise<number> {
    const source = await this.sourceOf(ctx, search.storeIds);
    if (source === null) return 0;
    const ids = matchingSelect(source, search).select('r.id').limit(cap);
    return tenantQuery(source.scope, this.records, COUNTED_ALIAS)
      .andWhere(`${COUNTED_ALIAS}.id IN (${ids.getQuery()})`, ids.getParameters())
      .getCount();
  }

  async rows(ctx: RequestContext, keys: readonly ReturnKey[]): Promise<ReturnRow[]> {
    if (keys.length === 0) return [];
    const scope = scopeOf(ctx);
    const where = { returnId: In(keys.map(({ id }) => id)) };
    const items = await this.items.find(scope, { where, order: { id: 'ASC' } });
    const lines = await this.lines.find(scope, { where, order: { id: 'ASC' } });
    const details: Details = {
      ...{ items, lines, found: await this.foundOf(scope, keys, { items, lines }) },
      orders: await this.details.findForDispatch(
        scope,
        [...new Set(keys.map(({ storeId }) => storeId))],
        [...new Set(keys.map(({ codOrderId }) => codOrderId))],
      ),
      carriers: await this.carriersOf(scope, keys),
    };
    return keys.map((key) => rowOf(key, details));
  }

  async hasOrder(ctx: RequestContext, code: string): Promise<boolean> {
    const source = await this.sourceOf(ctx);
    if (source === null) return false;
    return (await this.orders.idsByNumber(source.scope, codesOf(code), source.reach)).length > 0;
  }

  /** The reach is left to the select: an exchange order may be another member's than its original. */
  private async named(scope: TenantScope, search: ReturnsSearch): Promise<MatchSearch> {
    if (search.code === undefined) return search;
    return { ...search, orderIds: await this.orders.idsByNumber(scope, codesOf(search.code)) };
  }

  /** Each account of the page named once; a deleted one still is, its parcels still move. */
  private async carriersOf(scope: TenantScope, keys: readonly ReturnKey[]): Promise<Details['carriers']> {
    const found = new Map<string, ReturnRow['carrier']>();
    for (const id of new Set(keys.flatMap(({ carrierAccountId }) => carrierAccountId ?? []))) {
      const carrier = await this.shipments.of(scope, id);
      if (carrier !== null) found.set(id, { name: carrier.name, system: carrier.system });
    }
    return found;
  }

  private async foundOf(
    scope: TenantScope,
    keys: readonly ReturnKey[],
    { items, lines }: Pick<Details, 'items' | 'lines'>,
  ): Promise<Details['found']> {
    const found = new Map<string, FoundUnits>();
    for (const { id: returnId, storeId } of keys) {
      const own = lines.filter((line) => line.returnId === returnId);
      const isMissing = own.some(({ missingQty }) => missingQty > 0);
      const isRefused = items.some((item) => item.returnId === returnId && item.refusedQuantity > 0);
      if (isMissing && isRefused) {
        found.set(returnId, await this.stock.foundOf(scope, { returnId, storeId, lines: own }));
      }
    }
    return found;
  }

  /** A foreign cursor reads as invalid input. */
  private async selected(source: ReturnsSource, search: MatchSearch, window: ReturnsWindow) {
    try {
      return await keysSelect(source, search, window).getRawMany<ReturnKeyRaw>();
    } catch (error: unknown) {
      if (error instanceof CodOrderCursorInvalidError) throw new ReturnRefusalError(C.INVALID_INPUT);
      throw error;
    }
  }

  /** Null when the member sees no return at all; a named store out of reach reads as not found (ADR 0002). */
  private async sourceOf(ctx: RequestContext, storeIds?: readonly string[]): Promise<ReturnsSource | null> {
    const caller = listCallerOf(ctx, LIST_PERMISSIONS);
    const administratorId = await administratorIdOf(this.administrators, ctx);
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
    try {
      const reach = codOrderScopeOf(
        { ...caller, administratorId: administratorId === null ? undefined : String(administratorId) },
        stores.map(({ id, channelId }) => ({ storeId: String(id), channelId: String(channelId) })),
        storeIds,
      );
      return reach === undefined ? null : { scope: scopeOf(ctx), records: this.records, reach };
    } catch (error: unknown) {
      if (error instanceof CodOrderStoreRefusedError) throw new ReturnRefusalError(C.NOT_FOUND);
      throw error;
    }
  }
}
