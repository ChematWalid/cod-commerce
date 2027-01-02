import { parcelCheckOf, ParcelRepository } from '@cod/plugin-carriers';
import {
  asOperationContext,
  CodOrderCursorInvalidError,
  CodOrderDispatchReader,
  CodOrderFilterInvalidError,
  type CodOrderForDispatch,
  type CodOrderListPage,
  type CodOrderListPageRequest,
  CodOrderQueryService,
  CodOrderStoreRefusedError,
  listCallerOf,
} from '@cod/plugin-order-intake';
import { ActionStores, LabelStatuses } from '@cod/plugin-order-ops';
import { EveryStorePermissions, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  idSchema,
  PAYOUT_PERMISSION,
  type PermissionKey,
  type TenantScope,
  TRACKING_ERROR_CODES,
  type TrackingListPage,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { TrackingRefusalError } from '../domain/errors';
import type { ParcelHistoryRow } from '../domain/ports/apply-parcel-event.port';
import type { TrackedEnds, TrackedOrder, TrackedSearch, TrackingReads } from '../domain/ports/tracking-reads.port';
import { PartialWords } from '../application/partial-words';
import { ActionReachAdapter } from './action-reach.adapter';
import { type ParcelAccount, ParcelAccountsAdapter } from './parcel-accounts.adapter';
import { ParcelHistoryRepository } from './parcel-history.repository';
import { ShownEnds } from './shown-ends';
import { acceptanceOf, trackedRowOf } from './tracked-row';

const PERMISSIONS = { view: 'tracking.view', viewAll: 'tracking.view-all' } as const;
const ACTIONS: readonly PermissionKey[] = [
  'tracking.update',
  'orders.mark-delivered',
  'orders.parcels.mark-lost',
  'orders.parcels.correct-end',
  'orders.returns.reverse',
  'orders.acceptance.record',
  'orders.dispatch',
  'orders.print-labels',
  'tracking.view',
];

const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);

/** Intake's list refusal as tracking answers it: a store out of reach reads as not found (ADR 0002). */
async function translated<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    if (error instanceof CodOrderStoreRefusedError) throw new TrackingRefusalError(TRACKING_ERROR_CODES.NOT_FOUND);
    if (error instanceof CodOrderCursorInvalidError || error instanceof CodOrderFilterInvalidError) {
      throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    }
    throw error;
  }
}

const textOf = (order: CodOrderForDispatch | undefined): TrackedOrder['text'] => ({
  address: order?.recipient.address ?? null,
  buyerNote: order?.buyerNote ?? null,
});

/** A parcel whose account is unknown offers nothing. */
const NO_CARRIER: TrackedOrder['capabilities'] = {
  manualStatus: false,
  loginRefused: false,
  accountDeleted: false,
  silentDays: null,
  readsAsPartlyAccepted: () => false,
  validation: false,
  undispatch: false,
};

/** {@link TrackingReads} over intake's keyset list, its dispatch reader and carriers' parcels. */
@Injectable()
export class TrackingReadsAdapter implements TrackingReads<RequestContext> {
  // eslint-disable-next-line max-params -- wiring: one argument per source of a tracking row
  constructor(
    private readonly orders: CodOrderQueryService,
    private readonly details: CodOrderDispatchReader,
    private readonly parcels: ParcelRepository,
    private readonly accounts: ParcelAccountsAdapter,
    private readonly events: ParcelHistoryRepository,
    private readonly stores: ActionStores,
    private readonly administrators: AdministratorService,
    private readonly labels: LabelStatuses,
    private readonly reach: ActionReachAdapter,
    private readonly ended: ShownEnds,
    private readonly everyStore: EveryStorePermissions,
    private readonly partialWords: PartialWords,
  ) {}

  async page(ctx: RequestContext, search: TrackedSearch): Promise<TrackingListPage> {
    const { items, pageInfo } = await this.listed(ctx, search);
    const read = await this.beside(ctx, items);
    return { items: items.map((item) => this.rowOf(item, read)), pageInfo, showsPayout: read.showsPayout };
  }

  async count(ctx: RequestContext, search: TrackedSearch, cap: number): Promise<number> {
    const request = await this.requestOf(ctx, search);
    return translated(this.orders.countUpTo(asOperationContext(ctx), request, cap));
  }

  async one(ctx: RequestContext, codOrderId: string): Promise<TrackedOrder | null> {
    const id = idSchema.safeParse(codOrderId);
    if (!id.success) return null;
    const { items } = await this.listed(ctx, { orders: { ids: [id.data] }, tracking: { statusSets: [] } });
    const [item] = items;
    if (item === undefined) return null;
    const read = await this.beside(ctx, items);
    const order = read.orders.get(item.id);
    const carrier = read.carriers.get(item.tracking?.carrierAccountId ?? '') ?? null;
    const scope = scopeOf(ctx);
    const live = await this.liveOf(scope, item.id);
    return {
      row: this.rowOf(item, read),
      text: textOf(order),
      check: live === undefined ? null : parcelCheckOf(live),
      parcel:
        live === undefined
          ? null
          : { ...live, wasPartlyAccepted: await this.partialWords.saidOf(scope, { ...live, carrier }) },
      acceptance: acceptanceOf(item),
      takesAcceptance: item.tracking?.takesAcceptance === true,
      capabilities: carrier ?? NO_CARRIER,
    };
  }

  /** The order's parcel at a carrier. */
  private async liveOf(scope: TenantScope, codOrderId: string) {
    return (await this.parcels.ofOrders(scope, [codOrderId])).find((parcel) => parcel.state === 'dispatched');
  }

  async history(ctx: RequestContext, codOrderId: string): Promise<readonly ParcelHistoryRow[]> {
    const scope = scopeOf(ctx);
    const live = await this.liveOf(scope, codOrderId);
    return live === undefined ? [] : this.events.of(scope, live.id);
  }

  async ends(ctx: RequestContext, codOrderId: string): Promise<TrackedEnds> {
    return this.ended.of(ctx, await this.liveOf(scopeOf(ctx), codOrderId));
  }

  async grants(ctx: RequestContext, { id, storeId }: Parameters<TrackingReads<never>['grants']>[1]) {
    const held = await this.stores.holdings(ctx, ACTIONS);
    const can = (permission: PermissionKey): boolean => held.get(permission)?.has(storeId) ?? false;
    // The list may show parcels (`tracking.view-all`) of orders that are not the caller's to act on.
    const reached = ACTIONS.some(can) && (await this.reach.run(ctx, 'read', (reached) => reached.of([id]))).has(id);
    return {
      update: can('tracking.update'),
      deliver: can('orders.mark-delivered'),
      markLost: reached && can('orders.parcels.mark-lost'),
      correctEnd: reached && can('orders.parcels.correct-end'),
      recordAcceptance: reached && can('orders.acceptance.record'),
      reverseReturns: reached && can('orders.returns.reverse'),
      dispatch: reached && can('orders.dispatch'),
      print: reached && can('orders.print-labels'),
      refresh: reached && can('tracking.view'),
    };
  }

  private async requestOf(ctx: RequestContext, search: TrackedSearch): Promise<CodOrderListPageRequest> {
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId ?? '');
    const caller = {
      ...listCallerOf(ctx, PERMISSIONS),
      administratorId: administrator === undefined ? undefined : String(administrator.id),
    };
    return { caller, query: search.orders, tracking: search.tracking, now: new Date() };
  }

  private async listed(ctx: RequestContext, search: TrackedSearch): Promise<CodOrderListPage> {
    const request = await this.requestOf(ctx, search);
    return translated(this.orders.page(asOperationContext(ctx), request));
  }

  /** The products, the carrier accounts, the labels and the parcels gone at their carrier of a page, each read once. */
  private async beside(ctx: RequestContext, items: CodOrderListPage['items']) {
    const scope = scopeOf(ctx);
    const storeIds = [...new Set(items.map((item) => item.storeId))];
    const found = await this.details.findForDispatch(
      scope,
      storeIds,
      items.map((item) => item.id),
    );
    const accountIds = [...new Set(items.flatMap((item) => item.tracking?.carrierAccountId ?? []))];
    const parcels = await this.parcels.ofOrders(
      scope,
      items.map(({ id }) => id),
    );
    const live = parcels.filter(({ state }) => state === 'dispatched');
    const carriers = await Promise.all(accountIds.map(async (id) => [id, await this.accounts.of(scope, id)] as const));
    const carrierOf = new Map<string, ParcelAccount | null>(carriers);
    const cameBack = live
      .filter(({ trackingStatus }) => trackingStatus === 'returned')
      .map((parcel) => ({ ...parcel, carrier: carrierOf.get(parcel.carrierAccountId) ?? null }));
    const partial = await this.partialWords.among(scope, cameBack);
    return {
      cameBackAfterPartial: new Set(cameBack.flatMap(({ id, codOrderId }) => (partial.has(id) ? [codOrderId] : []))),
      orders: new Map<string, CodOrderForDispatch>(found.map((order) => [order.id, order])),
      carriers: carrierOf,
      labels: await this.labels.shown(scope),
      showsPayout: (await this.everyStore.heldOf(ctx, [PAYOUT_PERMISSION])).has(PAYOUT_PERMISSION),
      goneAt: new Map(live.map(({ codOrderId, carrierDeletedAt }) => [codOrderId, carrierDeletedAt])),
    };
  }

  private rowOf(item: CodOrderListPage['items'][number], read: Awaited<ReturnType<TrackingReadsAdapter['beside']>>) {
    const carrier = read.carriers.get(item.tracking?.carrierAccountId ?? '') ?? null;
    const carrierDeletedAt = read.goneAt.get(item.id) ?? null;
    const { labels, showsPayout } = read;
    const cameBackAfterPartial = read.cameBackAfterPartial.has(item.id);
    const beside = { carrier, labels, carrierDeletedAt, showsPayout, cameBackAfterPartial };
    return trackedRowOf(item, read.orders.get(item.id), beside);
  }
}
