import type { SpamBlockReason, TenantScope } from '@cod/shared';
import { coversBusiness, requireBusiness, type SpamReach } from '../domain/spam-reach';
import type { BuyerBans } from './buyer-bans.service';
import type { SpamBlockStore } from './ports/spam-blocks.port';

/** A phone's ban: why, and since when. */
export interface PhoneBan {
  readonly reason: SpamBlockReason;
  readonly since: Date;
}

/** Where a caller holds the keys a phone ban needs: `orders.spam.manage` and `.view-phone`, store by store (D4510). */
export type BanAuthority = Pick<SpamReach, 'businessStores' | 'manage' | 'viewPhone'>;

/**
 * The ban surface other plugins use (D4704): a thin facade over the business block list and its bans, so spam stays
 * the one owner of a buyer's standing and of who may change it. Customers reads it to project the standing (D4706)
 * and bans or unbans a phone through it from the block dialog (D4705).
 */
export class BuyerBanService {
  constructor(
    private readonly blocks: SpamBlockStore,
    private readonly bans: Pick<BuyerBans, 'ban' | 'unban'>,
  ) {}

  /** The ban on `phoneE164` in the scope's business; null when the phone is not banned. */
  async standingOf(scope: TenantScope, phoneE164: string): Promise<PhoneBan | null> {
    const block = await this.blocks.find(scope, { kind: 'phone', value: phoneE164 });
    return block === null ? null : { reason: block.reason, since: block.createdAt };
  }

  /**
   * Spam's rule for a phone ban (the `/orders/ban` endpoint's): `orders.spam.manage` and `.view-phone` on every store
   * of the business, so a one-store or masked caller cannot change what every store does, nor learn the standing.
   */
  mayBan(authority: BanAuthority): boolean {
    return coversBusiness(authority, authority.manage) && coversBusiness(authority, authority.viewPhone);
  }

  /**
   * Bans `phoneE164` in every store in its own transaction (`customer.banned` once); `created` false when it was
   * banned already. @throws SpamBusinessRefusedError when {@link mayBan} is false
   */
  async ban(
    scope: TenantScope,
    authority: BanAuthority,
    phoneE164: string,
    reason: SpamBlockReason,
  ): Promise<{ readonly created: boolean }> {
    this.requireAuthority(authority);
    const { created } = await this.bans.ban(scope, { kind: 'phone', value: phoneE164 }, reason);
    return { created };
  }

  /** Lifts the ban on `phoneE164` (`customer.unbanned` once); false when there was none. @throws as {@link ban} */
  async unban(scope: TenantScope, authority: BanAuthority, phoneE164: string): Promise<boolean> {
    this.requireAuthority(authority);
    return (await this.bans.unban(scope, { kind: 'phone', value: phoneE164 })) !== null;
  }

  private requireAuthority(authority: BanAuthority): void {
    requireBusiness(authority, authority.manage);
    requireBusiness(authority, authority.viewPhone);
  }
}
