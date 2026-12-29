import type {
  DiscardAndBlockBody,
  HeldDevicesQuery,
  HeldDeviceView,
  HeldDiscardedView,
  HeldFilter,
  HeldListQuery,
  HeldOrderFilter,
  HeldOrderRecord,
  HeldOrderView,
  HoldReleaseResult,
  SpamPage,
  SpamSummaryView,
  StoreId,
  TenantScope,
} from '@cod/shared';
import { heldOrderViewOf, heldVariantIdsOf, type RuleNames } from '../domain/held-order-view';
import { coversBusiness, requireBusiness, requireStores, type SpamReach } from '../domain/spam-reach';
import type { BuyerBans } from './buyer-bans.service';
import type { GoodsNamesPort } from './ports/goods-names.port';
import type { HeldOrdersPort } from './ports/held-orders.port';
import type { SpamRuleStore } from './ports/spam-rules.port';

/** Who calls the spam API: the request's business, its active store and what its roles grant, store by store. */
export interface SpamCaller {
  readonly scope: TenantScope;
  readonly activeStoreId: StoreId;
  readonly reach: SpamReach;
}

/** What the held review reads and writes through. */
export interface HeldOrdersPorts {
  readonly held: HeldOrdersPort;
  readonly bans: Pick<BuyerBans, 'ban'>;
  readonly rules: Pick<SpamRuleStore, 'list'>;
  readonly goods: GoodsNamesPort;
}

/** The holds a bulk discard reads per round. */
const DISCARD_ROUND = 100;

const pageOf = <T>(items: readonly T[], limit: number, lastId: string | undefined): SpamPage<T> => ({
  items,
  nextAfter: items.length === limit && lastId !== undefined ? lastId : null,
});

/**
 * The held orders review (D4500, D4510): lists and acts on held submits of the stores where the caller holds
 * `orders.spam.view` (reads) or `.manage` (actions), never another store or business. The phone is masked unless the
 * caller holds `orders.spam.view-phone` on the hold's store, and only such a caller may search by phone.
 */
export class HeldOrdersService {
  constructor(private readonly ports: HeldOrdersPorts) {}

  /** A page of held submits, newest first. @throws SpamStoreRefusedError for a store outside the caller's view. */
  async list(caller: SpamCaller, query: HeldListQuery): Promise<SpamPage<HeldOrderView>> {
    const { storeId, after, limit, ...filter } = query;
    const stores = requireStores(caller.reach.view, storeId);
    const records = await this.ports.held.list(caller.scope, stores, {
      ...this.filterOf(caller, stores, filter),
      limit,
      ...(after === undefined ? {} : { afterId: after }),
    });
    return pageOf(await this.viewsOf(caller, records), limit, records.at(-1)?.id);
  }

  /** A page of devices with held submits (By device), the newest hold first. */
  async devices(caller: SpamCaller, query: HeldDevicesQuery): Promise<SpamPage<HeldDeviceView>> {
    const stores = requireStores(caller.reach.view, query.storeId);
    const { limit, after } = query;
    const records = await this.ports.held.devices(caller.scope, stores, {
      limit,
      ...(after === undefined ? {} : { afterId: after }),
    });
    const views = await this.viewsOf(
      caller,
      records.map(({ latest }) => latest),
    );
    const items = views.flatMap((latest, index) => {
      const record = records[index];
      return record === undefined ? [] : [{ deviceKey: record.deviceKey, heldCount: record.heldCount, latest }];
    });
    return pageOf(items, limit, records.at(-1)?.latest.id);
  }

  /** Held submits per store the caller views (a store without any is left out), and whether it may block devices. */
  async summary(caller: SpamCaller): Promise<SpamSummaryView> {
    return {
      stores: await this.ports.held.counts(caller.scope, caller.reach.view),
      canBlock: coversBusiness(caller.reach, caller.reach.manage),
    };
  }

  /** "Not spam": places the hold as a pending order (D4507). */
  release(caller: SpamCaller, holdId: string): Promise<HoldReleaseResult> {
    return this.ports.held.release(caller.scope, caller.reach.manage, holdId);
  }

  /** Discards one hold; false when it is not one of the caller's managed stores. */
  discard(caller: SpamCaller, holdId: string): Promise<boolean> {
    return this.ports.held.discard(caller.scope, caller.reach.manage, holdId);
  }

  /**
   * Discards up to {@link DISCARD_ROUND} holds the filter names in the caller's managed stores, so one request stays
   * short; `more` says the caller should call again.
   */
  async discardAll(caller: SpamCaller, filter: HeldFilter): Promise<HeldDiscardedView> {
    const { storeId, ...rest } = filter;
    const stores = requireStores(caller.reach.manage, storeId);
    const round = await this.ports.held.list(caller.scope, stores, {
      ...this.filterOf(caller, stores, rest),
      limit: DISCARD_ROUND,
    });
    let discarded = 0;
    for (const hold of round) {
      if (await this.ports.held.discard(caller.scope, stores, hold.id)) discarded += 1;
    }
    return { discarded, more: round.length === DISCARD_ROUND };
  }

  /**
   * Blocks a device in every store of the business, then discards its holds in the caller's managed stores. The block
   * is business-wide, so it needs `.manage` on every store. @throws SpamBusinessRefusedError otherwise.
   */
  async discardAndBlock(caller: SpamCaller, body: DiscardAndBlockBody): Promise<HeldDiscardedView> {
    requireBusiness(caller.reach, caller.reach.manage);
    const ban = await this.ports.bans.ban(caller.scope, { kind: 'device', value: body.deviceKey }, body.reason);
    return { ...(await this.discardAll(caller, { deviceKey: body.deviceKey })), blocked: ban.created };
  }

  private async viewsOf(caller: SpamCaller, records: readonly HeldOrderRecord[]): Promise<HeldOrderView[]> {
    const goods = records.flatMap((record) =>
      heldVariantIdsOf(record).map((variantId) => ({ storeId: record.storeId, variantId })),
    );
    const [rules, nameOf] = await Promise.all([
      this.ruleNamesOf(caller, records),
      this.ports.goods.namesOf(caller.scope, goods),
    ]);
    return records.map((record) => {
      const { storeId } = record;
      const goodsOf = (variantId: string): string | null => nameOf({ storeId, variantId });
      return heldOrderViewOf(record, this.seesPhone(caller, storeId), { rules, goodsOf });
    });
  }

  /** The names of the rules the page's `RULE` holds matched, read per store of the page (all within the caller's view). */
  private async ruleNamesOf(caller: SpamCaller, records: readonly HeldOrderRecord[]): Promise<RuleNames> {
    const stores = new Set(
      records.filter(({ reasons }) => reasons.some(({ code }) => code === 'RULE')).map(({ storeId }) => storeId),
    );
    const rules = await Promise.all([...stores].map((storeId) => this.ports.rules.list(caller.scope, storeId)));
    return new Map(rules.flat().map(({ id, name }) => [id, name]));
  }

  private seesPhone(caller: SpamCaller, storeId: StoreId): boolean {
    return caller.reach.viewPhone.includes(storeId);
  }

  /** The filter as the reader takes it: phone digits are searched only when the caller sees every store's phones. */
  private filterOf(
    caller: SpamCaller,
    stores: readonly StoreId[],
    filter: Omit<HeldFilter, 'storeId'>,
  ): HeldOrderFilter {
    return { ...filter, searchPhones: stores.every((storeId) => this.seesPhone(caller, storeId)) };
  }
}
