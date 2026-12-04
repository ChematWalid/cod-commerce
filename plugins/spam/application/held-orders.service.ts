import type {
  DiscardAndBlockBody,
  HeldDevicesQuery,
  HeldDeviceView,
  HeldDiscardedView,
  HeldFilter,
  HeldListQuery,
  HeldOrderFilter,
  HeldOrderView,
  HoldReleaseResult,
  SpamPage,
  SpamSummaryView,
  StoreId,
  TenantScope,
} from '@cod/shared';
import { SpamBusinessRefusedError, SpamStoreRefusedError } from '../domain/errors';
import { heldOrderViewOf } from '../domain/held-order-view';
import { coversBusiness, type SpamReach, storesFor } from '../domain/spam-reach';
import type { BuyerBans } from './buyer-bans.service';
import type { HeldOrdersPort } from './ports/held-orders.port';

/** Who calls the spam API: the request's business and what its roles grant, store by store. */
export interface SpamCaller {
  readonly scope: TenantScope;
  readonly reach: SpamReach;
}

/** What the held review reads and writes through. */
export interface HeldOrdersPorts {
  readonly held: HeldOrdersPort;
  readonly bans: Pick<BuyerBans, 'ban'>;
}

/** The holds a bulk discard reads per round. */
const DISCARD_ROUND = 100;

const pageOf = <T>(items: readonly T[], limit: number, lastId: string | undefined): SpamPage<T> => ({
  items,
  nextAfter: items.length === limit && lastId !== undefined ? lastId : null,
});

/** The stores of a request, or a refusal when it names one the caller holds no grant on. */
function requireStores(granted: readonly StoreId[], storeId: string | undefined): readonly StoreId[] {
  const stores = storesFor(granted, storeId);
  if (stores === null) throw new SpamStoreRefusedError();
  return stores;
}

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
    const items = records.map((record) => heldOrderViewOf(record, this.seesPhone(caller, record.storeId)));
    return pageOf(items, limit, records.at(-1)?.id);
  }

  /** A page of devices with held submits (By device), the newest hold first. */
  async devices(caller: SpamCaller, query: HeldDevicesQuery): Promise<SpamPage<HeldDeviceView>> {
    const stores = requireStores(caller.reach.view, query.storeId);
    const { limit, after } = query;
    const records = await this.ports.held.devices(caller.scope, stores, {
      limit,
      ...(after === undefined ? {} : { afterId: after }),
    });
    const items = records.map(({ deviceKey, heldCount, latest }) => ({
      deviceKey,
      heldCount,
      latest: heldOrderViewOf(latest, this.seesPhone(caller, latest.storeId)),
    }));
    return pageOf(items, limit, records.at(-1)?.latest.id);
  }

  /** Held submits per store the caller views; a store without any is left out. */
  async summary(caller: SpamCaller): Promise<SpamSummaryView> {
    return { stores: await this.ports.held.counts(caller.scope, caller.reach.view) };
  }

  /** "Not spam": places the hold as a pending order (D4507). */
  release(caller: SpamCaller, holdId: string): Promise<HoldReleaseResult> {
    return this.ports.held.release(caller.scope, caller.reach.manage, holdId);
  }

  /** Discards one hold; false when it is not one of the caller's managed stores. */
  discard(caller: SpamCaller, holdId: string): Promise<boolean> {
    return this.ports.held.discard(caller.scope, caller.reach.manage, holdId);
  }

  /** Discards every hold the filter names in the caller's managed stores; how many went. */
  async discardAll(caller: SpamCaller, filter: HeldFilter): Promise<HeldDiscardedView> {
    const { storeId, ...rest } = filter;
    const stores = requireStores(caller.reach.manage, storeId);
    const narrowed = this.filterOf(caller, stores, rest);
    let discarded = 0;
    let afterId: string | undefined;
    for (;;) {
      const round = await this.ports.held.list(caller.scope, stores, {
        ...narrowed,
        limit: DISCARD_ROUND,
        ...(afterId === undefined ? {} : { afterId }),
      });
      for (const hold of round) {
        if (await this.ports.held.discard(caller.scope, stores, hold.id)) discarded += 1;
      }
      if (round.length < DISCARD_ROUND) return { discarded };
      afterId = round.at(-1)?.id;
    }
  }

  /**
   * Blocks a device in every store of the business, then discards its holds in the caller's managed stores. The block
   * is business-wide, so it needs `.manage` on every store. @throws SpamBusinessRefusedError otherwise.
   */
  async discardAndBlock(caller: SpamCaller, body: DiscardAndBlockBody): Promise<HeldDiscardedView> {
    if (!coversBusiness(caller.reach, caller.reach.manage)) throw new SpamBusinessRefusedError();
    const ban = await this.ports.bans.ban(caller.scope, { kind: 'device', value: body.deviceKey }, body.reason);
    const { discarded } = await this.discardAll(caller, { deviceKey: body.deviceKey });
    return { discarded, blocked: ban.created };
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
