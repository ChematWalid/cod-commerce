import type { TenantScope } from '@cod/shared';
import { CUSTOMER_REBUILD_BUSINESS_PAGE, CUSTOMER_REBUILD_PHONE_PAGE as PAGE } from '../domain/constants';
import { counterPatchOf, standingPatchOf } from '../domain/customer-row';
import type {
  BuyerBanPort,
  BuyerOrdersPort,
  CustomerBusinesses,
  CustomerStore,
  CustomerTransactions,
} from './ports/customer-projection.port';

/** What the projection reads and writes through. */
export interface CustomerProjectionPorts {
  readonly orders: Pick<BuyerOrdersPort, 'statsOf' | 'phoneOf' | 'phonesAfter'>;
  readonly bans: Pick<BuyerBanPort, 'standingOf'>;
  readonly customers: CustomerStore;
  readonly transactions: CustomerTransactions;
  readonly businesses: CustomerBusinesses;
  /** Called with a business whose rebuild failed; the others still run. */
  readonly onRebuildFailure: (scope: TenantScope, error: unknown) => void;
}

/** What an order event did: `skipped` when its order is not the business's (nothing to count). */
export type ProjectionOutcome = 'applied' | 'skipped';

/** What one rebuild of every business did. */
export interface RebuildOutcome {
  businesses: number;
  phones: number;
  failed: number;
}

/**
 * Keeps `cod_customer` in step with orders and bans (D4700, D4706). Every write is a recount or a re-read of the
 * current state under the phone's row lock, never a delta, so a retried, late or parallel event leaves the right row.
 * The order columns and the ban columns are written apart, and the note never.
 */
export class CustomerProjection {
  constructor(private readonly ports: CustomerProjectionPorts) {}

  /** Recounts the buyer of order `codOrderId`, in the caller's transaction. */
  async orderChanged(scope: TenantScope, codOrderId: string): Promise<ProjectionOutcome> {
    const phone = await this.ports.orders.phoneOf(scope, codOrderId);
    if (phone === null) return 'skipped';
    await this.recount(scope, phone);
    return 'applied';
  }

  /** Writes the phone's current ban standing, in the caller's transaction; a phone without orders gets a row. */
  async banChanged(scope: TenantScope, phoneE164: string): Promise<void> {
    await this.ports.customers.lock(scope, phoneE164);
    await this.writeStanding(scope, phoneE164);
  }

  /** Recounts and re-reads every buyer of every business (backfill and nightly reconcile, D4701). */
  async rebuildAll(): Promise<RebuildOutcome> {
    const outcome: RebuildOutcome = { businesses: 0, phones: 0, failed: 0 };
    let after: string | undefined;
    for (;;) {
      const page = await this.ports.businesses.after(after, CUSTOMER_REBUILD_BUSINESS_PAGE);
      for (const scope of page) await this.rebuildOne(scope, outcome);
      if (page.length < CUSTOMER_REBUILD_BUSINESS_PAGE) return outcome;
      after = page.at(-1)?.businessId;
    }
  }

  /**
   * Every buyer phone of the scope's business, each in its own transaction; how many. Then every row the walk did not
   * reach (a phone whose orders all moved to another number by a contact edit, D4714, or banned before any order),
   * which a recount zeroes and strips of its contact unless it holds a ban or a note.
   */
  async rebuild(scope: TenantScope): Promise<number> {
    const since = new Date();
    const withOrders = await this.walk((after) => this.ports.orders.phonesAfter(scope, after, PAGE), scope);
    const left = await this.walk((after) => this.ports.customers.untouchedSince(scope, since, after, PAGE), scope);
    return withOrders + left;
  }

  /** Re-reads and recounts every phone `pageAfter` lists, a page at a time; how many. */
  private async walk(
    pageAfter: (after: string | null) => Promise<readonly string[]>,
    scope: TenantScope,
  ): Promise<number> {
    let after: string | null = null;
    let phones = 0;
    for (;;) {
      const page = await pageAfter(after);
      for (const phone of page) {
        await this.ports.transactions.run(scope, async (tx) => {
          await this.ports.customers.lock(tx, phone);
          await this.writeStanding(tx, phone);
          await this.countOrders(tx, phone);
        });
      }
      phones += page.length;
      if (page.length < PAGE) return phones;
      after = page.at(-1) ?? null;
    }
  }

  private async rebuildOne(scope: TenantScope, outcome: RebuildOutcome): Promise<void> {
    outcome.businesses += 1;
    try {
      outcome.phones += await this.rebuild(scope);
    } catch (error: unknown) {
      outcome.failed += 1;
      this.ports.onRebuildFailure(scope, error);
    }
  }

  private async recount(scope: TenantScope, phoneE164: string): Promise<void> {
    await this.ports.customers.lock(scope, phoneE164);
    await this.countOrders(scope, phoneE164);
  }

  /** Writes the phone's counters, its row locked by the caller. */
  private async countOrders(scope: TenantScope, phoneE164: string): Promise<void> {
    const counts = await this.ports.orders.statsOf(scope, phoneE164);
    await this.ports.customers.writeCounters(scope, phoneE164, counterPatchOf(counts));
    if (counts === null) await this.ports.customers.clearIdleContact(scope, phoneE164);
  }

  private async writeStanding(scope: TenantScope, phoneE164: string): Promise<void> {
    const standing = await this.ports.bans.standingOf(scope, phoneE164);
    await this.ports.customers.writeStanding(scope, phoneE164, standingPatchOf(standing));
  }
}
