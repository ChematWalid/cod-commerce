import type { SpamBlockReason, TenantScope } from '@cod/shared';
import type { SpamBlockStore } from './ports/spam-blocks.port';

/** A phone's ban: why, and since when. */
export interface PhoneBan {
  readonly reason: SpamBlockReason;
  readonly since: Date;
}

/**
 * The ban surface other plugins use (D4704): a thin read of the business block list with no rule of its own, so spam
 * stays the one owner of a buyer's standing. Customers reads it to project the standing (D4706).
 */
export class BuyerBanService {
  constructor(private readonly blocks: SpamBlockStore) {}

  /** The ban on `phoneE164` in the scope's business; null when the phone is not banned. */
  async standingOf(scope: TenantScope, phoneE164: string): Promise<PhoneBan | null> {
    const block = await this.blocks.find(scope, { kind: 'phone', value: phoneE164 });
    return block === null ? null : { reason: block.reason, since: block.createdAt };
  }
}
