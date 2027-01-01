import { TOWN_DIRECTORY, type TownDirectory } from '@cod/plugin-geo';
import { type CodOrderExportFacts, type CodOrderListItem, CodOrderReader } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { isWilayaCode, type OrderListQuery, PAYOUT_PERMISSION, type TrackingListQuery, WILAYAS } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import {
  exportPermissionsOf,
  type OrderExportJobRequest,
  type OrderExportSource,
  type PlaceNameScript,
  tellsPayout,
} from '../domain/order-export';
import type { OrderExportPage, OrderExportReadsPort } from '../domain/ports/order-export.port';
import { ExportActorAccess } from './export-actor-access';
import { ExportCarrierNames } from './export-carrier-names';
import { type ListCaller, OrderListAdapter } from './order-list.adapter';

type Ctx = ExportContext<RequestContext>;

const NO_FACTS: CodOrderExportFacts = { subtotal: 0, appliedOffers: [], refusedUnits: 0 };

/** The wilaya's name in `script` (shared data, as the geo seed), or its code for one the data does not name. */
function wilayaNameOf(code: string, script: PlaceNameScript): string {
  if (!isWilayaCode(code)) return code;
  return WILAYAS.find((wilaya) => wilaya.code === code)?.names?.[script] ?? code;
}

/**
 * The worker's reach: the job's store whole ({@link OrderExportReadsAdapter.mayStillExport} asked for every key its query needs, D4203), read on the store's own
 * channel, which the worker's context is; its actor stands for `assignee=me`. A request reads as its session.
 */
function jobCallerOf(ctx: Ctx): ListCaller | undefined {
  if (ctx.job === undefined) return undefined;
  const channel = [String(ctx.request.channelId)];
  const { administratorId } = ctx.job;
  return {
    businessId: ctx.businessId,
    reachableStoreIds: [ctx.job.storeId],
    viewChannelIds: channel,
    viewAllChannelIds: channel,
    stockWarningChannelIds: channel,
    administratorId: administratorId === null ? undefined : String(administratorId),
  };
}

/**
 * {@link OrderExportReadsPort} over intake's list (D4200, the caller's reach and its refusals as the list's), its
 * export facts and geo's town directory (M5): place names come from the reference data, never from the order.
 */
@Injectable()
export class OrderExportReadsAdapter implements OrderExportReadsPort<Ctx> {
  // eslint-disable-next-line max-params -- wiring: one argument per source of an export row
  constructor(
    private readonly list: OrderListAdapter,
    private readonly reader: CodOrderReader,
    @Inject(TOWN_DIRECTORY) private readonly towns: TownDirectory,
    private readonly access: ExportActorAccess,
    private readonly carriers: ExportCarrierNames,
  ) {}

  /** The job's actor on its store's channel, which the worker's context is; a job with no actor holds nothing. */
  async mayStillExport(ctx: Ctx, request: OrderExportJobRequest): Promise<boolean> {
    const administratorId = ctx.job?.administratorId ?? null;
    if (administratorId === null) return false;
    const actor = { administratorId, businessId: ctx.businessId };
    const channelId = String(ctx.request.channelId);
    if (!(await this.access.holdsWholeStore(ctx.request, actor, channelId, exportPermissionsOf(request)))) return false;
    return !tellsPayout(request) || this.access.holdsOnEveryStore(ctx.request, actor, channelId, PAYOUT_PERMISSION);
  }

  countUpTo(ctx: Ctx, query: OrderListQuery, cap: number, tracking?: TrackingListQuery): Promise<number> {
    return this.list.countUpTo(ctx.request, query, cap, tracking);
  }

  carrierNames(ctx: Ctx, accountIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return this.carriers.of(new RequestTenantScope(ctx.request, ctx.businessId), accountIds);
  }

  async page(
    ctx: Ctx,
    query: OrderListQuery,
    script: PlaceNameScript,
    tracking?: TrackingListQuery,
  ): Promise<OrderExportPage> {
    const { items, pageInfo } = await this.list.page(ctx.request, query, jobCallerOf(ctx), tracking);
    const scope = new RequestTenantScope(ctx.request, ctx.businessId);
    const facts = await this.reader.exportFactsOf(
      scope,
      items.map((item) => item.id),
    );
    const rows = await Promise.all(items.map((item) => this.sourceOf(item, facts.get(item.id) ?? NO_FACTS, script)));
    return { rows, endCursor: pageInfo.endCursor, hasNextPage: pageInfo.hasNextPage };
  }

  private async sourceOf(
    item: CodOrderListItem,
    facts: CodOrderExportFacts,
    script: PlaceNameScript,
  ): Promise<OrderExportSource> {
    const town = isWilayaCode(item.wilayaCode) ? await this.towns.townOf(item.wilayaCode, item.communeOns) : undefined;
    const townName = script === 'ar' ? town?.arabicName : town?.name;
    return {
      ...item,
      wilayaName: wilayaNameOf(item.wilayaCode, script),
      communeName: townName ?? String(item.communeOns),
      subtotal: facts.subtotal,
      refusedUnits: facts.refusedUnits,
      offers: facts.appliedOffers.map((offer) => offer.code ?? offer.offerId),
    };
  }
}
