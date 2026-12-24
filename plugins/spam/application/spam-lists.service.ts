import {
  type AllowedPhoneView,
  MAX_TRUSTED_DEVICES,
  type OrderBanBody,
  type OrderBanView,
  type OrderUnbanBody,
  type OrderUnbanView,
  maskPhone,
  type SpamBlockView,
  type SpamPage,
  type SpamPageQuery,
  type TenantScope,
  type TrustedDeviceView,
} from '@cod/shared';
import { TrustedDevicesFullError } from '../domain/errors';
import { type BlockTarget, blockTargetOf, type SpamBlockRow } from '../domain/spam-block';
import { coversBusiness, requireBusiness } from '../domain/spam-reach';
import type { BuyerBans } from './buyer-bans.service';
import type { SpamCaller } from './held-orders.service';
import type { ListPage, SpamBlockStore } from './ports/spam-blocks.port';
import type { SpamListEntry, SpamListStore } from './ports/spam-lists.port';

/** What the business-wide lists read and write through. */
export interface SpamListsPorts {
  readonly allowed: SpamListStore;
  readonly trusted: SpamListStore;
  readonly blocks: Pick<SpamBlockStore, 'list' | 'findById'>;
  readonly bans: Pick<BuyerBans, 'ban' | 'unban' | 'unbanById'>;
}

const pageOf = <T extends { readonly id: string }>(items: readonly T[], limit: number): SpamPage<T> => ({
  items,
  nextAfter: items.length === limit ? (items.at(-1)?.id ?? null) : null,
});

const listPage = ({ limit, after }: SpamPageQuery): ListPage => ({
  limit,
  ...(after === undefined ? {} : { afterId: after }),
});

/**
 * The business-wide block list, never-hold numbers and trusted devices (D4506). Any spam viewer reads them; a write
 * needs `orders.spam.manage` on every store of the business, so a one-store role cannot change what every store
 * does. A phone shows in full only to a caller holding `orders.spam.view-phone` on every store (D4510), and only that
 * caller may ban it, lift its ban (by either route) or add it to the never-hold numbers.
 */
export class SpamListsService {
  constructor(private readonly ports: SpamListsPorts) {}

  /** A page of the block list, newest first. */
  async blocks(caller: SpamCaller, page: SpamPageQuery): Promise<SpamPage<SpamBlockView>> {
    const rows = await this.ports.blocks.list(caller.scope, listPage(page));
    return pageOf(
      rows.map((row) => this.blockView(caller, row)),
      page.limit,
    );
  }

  /** Bans a phone or device in every store of the business (`customer.banned` once); a repeat keeps the row. */
  async ban(caller: SpamCaller, body: OrderBanBody): Promise<OrderBanView> {
    const target = this.writableTarget(caller, body);
    const { block, created } = await this.ports.bans.ban(caller.scope, target, body.reason);
    return { block: this.blockView(caller, block), created };
  }

  /** Lifts the ban on a phone or device in every store (`customer.unbanned` once); false when none was there. */
  async unban(caller: SpamCaller, body: OrderUnbanBody): Promise<OrderUnbanView> {
    return { unbanned: (await this.ports.bans.unban(caller.scope, this.writableTarget(caller, body))) !== null };
  }

  /** Lifts block `id` (and writes `customer.unbanned`); false when the business holds no such block. */
  async unblock(caller: SpamCaller, id: string): Promise<boolean> {
    requireBusiness(caller.reach, caller.reach.manage);
    const block = await this.ports.blocks.findById(caller.scope, id);
    if (block === null) return false;
    if (block.kind === 'phone') this.requirePhoneWriter(caller);
    return (await this.ports.bans.unbanById(caller.scope, id)) !== null;
  }

  /** A page of never-hold numbers, newest first. */
  async allowedPhones(caller: SpamCaller, page: SpamPageQuery): Promise<SpamPage<AllowedPhoneView>> {
    const entries = await this.ports.allowed.list(caller.scope, listPage(page));
    return pageOf(
      entries.map((entry) => this.phoneView(caller, entry)),
      page.limit,
    );
  }

  /** Adds a never-hold number (E.164); a number already listed answers its entry. */
  async allowPhone(caller: SpamCaller, phoneE164: string): Promise<AllowedPhoneView> {
    this.requirePhoneWriter(caller);
    return this.phoneView(caller, await this.ports.allowed.add(caller.scope, phoneE164));
  }

  /** Removes never-hold number `id`; false when the business holds no such entry. */
  async removeAllowedPhone(caller: SpamCaller, id: string): Promise<boolean> {
    requireBusiness(caller.reach, caller.reach.manage);
    return this.ports.allowed.delete(caller.scope, id);
  }

  /** A page of trusted devices, newest first. */
  async trustedDevices(caller: SpamCaller, page: SpamPageQuery): Promise<SpamPage<TrustedDeviceView>> {
    const entries = await this.ports.trusted.list(caller.scope, listPage(page));
    return pageOf(entries.map(deviceView), page.limit);
  }

  /** Trusts a device for the caller's business. @throws TrustedDevicesFullError at {@link MAX_TRUSTED_DEVICES}. */
  async trust(caller: SpamCaller, deviceKey: string): Promise<TrustedDeviceView> {
    requireBusiness(caller.reach, caller.reach.manage);
    return this.trustDevice(caller.scope, deviceKey);
  }

  /**
   * Trusts `deviceKey` in the scope's business; a device already trusted answers its entry. Also the `device.trusted`
   * consumer's path (D4511). shortcut: two adds racing at 49 devices can make 51; add a per-business lock if it matters.
   * @throws TrustedDevicesFullError at {@link MAX_TRUSTED_DEVICES}
   */
  async trustDevice(scope: TenantScope, deviceKey: string): Promise<TrustedDeviceView> {
    const existing = await this.ports.trusted.find(scope, deviceKey);
    if (existing !== null) return deviceView(existing);
    if ((await this.ports.trusted.count(scope)) >= MAX_TRUSTED_DEVICES) throw new TrustedDevicesFullError();
    return deviceView(await this.ports.trusted.add(scope, deviceKey));
  }

  /** Stops trusting device entry `id`; false when the business holds no such entry. */
  async untrust(caller: SpamCaller, id: string): Promise<boolean> {
    requireBusiness(caller.reach, caller.reach.manage);
    return this.ports.trusted.delete(caller.scope, id);
  }

  /** The ban target, for a caller who may write it. @throws SpamBusinessRefusedError */
  private writableTarget(caller: SpamCaller, body: OrderBanBody | OrderUnbanBody): BlockTarget {
    requireBusiness(caller.reach, caller.reach.manage);
    const target = blockTargetOf(body);
    if (target.kind === 'phone') this.requirePhoneWriter(caller);
    return target;
  }

  /**
   * A write naming a phone needs `.manage` and `.view-phone` on every store, else its answer (`created`, `unbanned`)
   * would tell a masked caller whether a number is listed. @throws SpamBusinessRefusedError
   */
  private requirePhoneWriter(caller: SpamCaller): void {
    requireBusiness(caller.reach, caller.reach.manage);
    requireBusiness(caller.reach, caller.reach.viewPhone);
  }

  private seesPhones(caller: SpamCaller): boolean {
    return coversBusiness(caller.reach, caller.reach.viewPhone);
  }

  private phoneView(caller: SpamCaller, entry: SpamListEntry): AllowedPhoneView {
    const phone = this.seesPhones(caller) ? entry.value : maskPhone(entry.value);
    return { id: entry.id, phone, createdAt: entry.createdAt.toISOString() };
  }

  private blockView(caller: SpamCaller, row: SpamBlockRow): SpamBlockView {
    const masked = row.kind === 'phone' && !this.seesPhones(caller);
    const value = masked ? maskPhone(row.value) : row.value;
    return { id: row.id, kind: row.kind, value, reason: row.reason, createdAt: row.createdAt.toISOString() };
  }
}

const deviceView = (entry: SpamListEntry): TrustedDeviceView => ({
  id: entry.id,
  deviceKey: entry.value,
  createdAt: entry.createdAt.toISOString(),
});
