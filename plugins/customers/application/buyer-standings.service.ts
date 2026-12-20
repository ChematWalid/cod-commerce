import type { SpamBlockReason, TenantScope } from '@cod/shared';
import type { CustomerReadStore } from './ports/customers-api.port';

/** A buyer phone's ban as the customer row holds it (D4706). */
export interface BuyerStanding {
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
}

const NOT_BANNED: BuyerStanding = { isBanned: false, banReason: null };

/**
 * The ban standing of buyer phones for another plugin's order lists and pages (D4706): read from the projection, so
 * orders need no ban columns of their own. Exported from the customers entry; orders read it once S2/S3 consume it.
 */
export class BuyerStandings {
  constructor(private readonly customers: Pick<CustomerReadStore, 'standingsOf'>) {}

  /** Each of `phones` (E.164) with its standing in the scope's business; a phone without a customer is not banned. */
  async byPhones(scope: TenantScope, phones: readonly string[]): Promise<ReadonlyMap<string, BuyerStanding>> {
    const unique = [...new Set(phones)];
    if (unique.length === 0) return new Map();
    const rows = await this.customers.standingsOf(scope, unique);
    const banned = new Map(rows.map((row) => [row.phoneE164, row]));
    return new Map(
      unique.map((phone) => {
        const row = banned.get(phone);
        return [phone, row === undefined ? NOT_BANNED : { isBanned: row.isBanned, banReason: row.banReason }];
      }),
    );
  }
}
