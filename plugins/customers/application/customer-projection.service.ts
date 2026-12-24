import type { TenantScope } from '@cod/shared';
import { CUSTOMER_REBUILD_BUSINESS_PAGE, CUSTOMER_REBUILD_PHONE_PAGE as PAGE } from '../domain/constants';
import { counterPatchOf, standingPatchOf } from '../domain/customer-row';
import type {
  BuyerBanPort,
  BuyerOrdersPort,
  CustomerBusinesses,
  CustomerStore,
  CustomerTransactions,
  RebuildCursor,
} from './ports/customer-projection.port';
import type { CustomersSignals } from './ports/customers-signals.port';

/** What the projection reads and writes through. */
export interface CustomerProjectionPorts {
  readonly orders: Pick<BuyerOrdersPort, 'statsOf' | 'phoneOf' | 'phonesAfter'>;
  readonly bans: Pick<BuyerBanPort, 'standingOf'>;
  readonly customers: CustomerStore;
  readonly transactions: CustomerTransactions;
  readonly businesses: CustomerBusinesses;
  /** Where a rebuild that ran out of time keeps its place. */
  readonly cursor: RebuildCursor;
  readonly signals: Pick<CustomersSignals, 'rebuildBusiness' | 'rebuildRun'>;
  /** Epoch milliseconds, for the rebuild's time budget. */
  readonly now: () => number;
  /** Called with a business whose rebuild failed, at most once per run; the others still run. */
  readonly onRebuildFailure: (scope: TenantScope, error: unknown, failedPhones: number) => void;
}

/** What an order event did: `skipped` when its order is not the business's (nothing to count). */
export type ProjectionOutcome = 'applied' | 'skipped';

/** The phones one business's rebuild could not recount. */
interface PhoneFailures {
  readonly phones: Set<string>;
  firstError: unknown;
}

/** What one business's rebuild did. */
export interface ScopeRebuild {
  readonly phones: number;
  readonly failedPhones: number;
  /** The first phone's error, when one failed. */
  readonly firstError: unknown;
}

/** What one rebuild of every business did. */
export interface RebuildOutcome {
  businesses: number;
  phones: number;
  /** Businesses with at least one phone, or their whole walk, failed. */
  failed: number;
  failedPhones: number;
  /** True when the time budget ended the pass before the last business; the next run resumes after it. */
  stopped: boolean;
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

  /**
   * Recounts and re-reads every buyer of the businesses after the saved place (backfill and nightly reconcile, D4701),
   * recording each finished business. Past `budgetMs` it stops between two businesses and keeps its place, so a
   * platform too big for one run is finished by the next ones; reaching the end forgets the place.
   * shortcut: a run that resumes does not go back to the businesses before its place, so they wait for the pass after.
   */
  async rebuildAll(budgetMs = Number.POSITIVE_INFINITY): Promise<RebuildOutcome> {
    const outcome: RebuildOutcome = { businesses: 0, phones: 0, failed: 0, failedPhones: 0, stopped: false };
    const deadline = this.ports.now() + budgetMs;
    let after = await this.ports.cursor.get();
    for (;;) {
      const page = await this.ports.businesses.after(after, CUSTOMER_REBUILD_BUSINESS_PAGE);
      for (const scope of page) {
        if (this.ports.now() >= deadline) {
          this.ports.signals.rebuildRun('stopped');
          return { ...outcome, stopped: true };
        }
        await this.rebuildOne(scope, outcome);
        await this.ports.cursor.set(scope.businessId);
      }
      if (page.length < CUSTOMER_REBUILD_BUSINESS_PAGE) {
        await this.ports.cursor.set(undefined);
        this.ports.signals.rebuildRun('complete');
        return outcome;
      }
      after = page.at(-1)?.businessId;
    }
  }

  /**
   * Every buyer phone of the scope's business, each in its own transaction. Then every row the walk did not reach (a
   * phone whose orders all moved to another number by a contact edit, D4714, or banned before any order), which a
   * recount zeroes and strips of its contact unless it holds a ban or a note. A phone that fails is skipped, so one
   * bad row never leaves the others stale.
   */
  async rebuild(scope: TenantScope): Promise<ScopeRebuild> {
    const since = new Date();
    const failures: PhoneFailures = { phones: new Set(), firstError: undefined };
    const withOrders = await this.walk((after) => this.ports.orders.phonesAfter(scope, after, PAGE), scope, failures);
    const untouched = (after: string | null) => this.ports.customers.untouchedSince(scope, since, after, PAGE);
    const left = await this.walk(untouched, scope, failures);
    return { phones: withOrders + left, failedPhones: failures.phones.size, firstError: failures.firstError };
  }

  /** Re-reads and recounts every phone `pageAfter` lists, a page at a time; how many succeeded. */
  private async walk(
    pageAfter: (after: string | null) => Promise<readonly string[]>,
    scope: TenantScope,
    failures: PhoneFailures,
  ): Promise<number> {
    let after: string | null = null;
    let phones = 0;
    for (;;) {
      const page = await pageAfter(after);
      for (const phone of page) {
        // A phone that failed in the first walk is still untouched, so the second lists it again.
        if (!failures.phones.has(phone) && (await this.rebuildPhone(scope, phone, failures))) phones += 1;
      }
      if (page.length < PAGE) return phones;
      after = page.at(-1) ?? null;
    }
  }

  private async rebuildPhone(scope: TenantScope, phone: string, failures: PhoneFailures): Promise<boolean> {
    try {
      await this.ports.transactions.run(scope, async (tx) => {
        await this.ports.customers.lock(tx, phone);
        await this.writeStanding(tx, phone);
        await this.countOrders(tx, phone);
      });
      return true;
    } catch (error: unknown) {
      failures.phones.add(phone);
      failures.firstError ??= error;
      return false;
    }
  }

  private async rebuildOne(scope: TenantScope, outcome: RebuildOutcome): Promise<void> {
    outcome.businesses += 1;
    try {
      const { phones, failedPhones, firstError } = await this.rebuild(scope);
      outcome.phones += phones;
      outcome.failedPhones += failedPhones;
      if (failedPhones > 0) this.rebuildFailed(scope, outcome, firstError, failedPhones);
      else this.ports.signals.rebuildBusiness('rebuilt');
    } catch (error: unknown) {
      this.rebuildFailed(scope, outcome, error, 0);
    }
  }

  private rebuildFailed(scope: TenantScope, outcome: RebuildOutcome, error: unknown, failedPhones: number): void {
    outcome.failed += 1;
    this.ports.signals.rebuildBusiness('failed');
    this.ports.onRebuildFailure(scope, error, failedPhones);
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
