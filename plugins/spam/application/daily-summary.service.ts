import type { StoreId } from '@cod/shared';
import { SUMMARY_STORE_PAGE } from '../domain/constants';
import { dueSummaryDay } from '../domain/summary-schedule';
import type { DailySummaryLedger, SummaryStore, SummaryStoreDirectory } from './ports/daily-summary.port';
import type { HeldOrdersPort } from './ports/held-orders.port';

/** What the summary run reads, writes and reports through. */
export interface DailySummaryPorts {
  readonly stores: SummaryStoreDirectory;
  readonly ledger: DailySummaryLedger;
  readonly held: HeldOrdersPort;
  /** Called with the failing store and the error; a store that fails never stops the others. */
  readonly onFailure: (store: SummaryStore, error: unknown) => void;
}

/** What one run did: summaries sent and stores that failed (they are tried again at the next run). */
export interface DailySummaryOutcome {
  sent: number;
  failed: number;
}

/**
 * The daily spam summary (D4505): every active store whose local `summaryTime` has passed and whose summary has not
 * gone today gets one `spam.daily-summary` event with its held count. Safe to run late and twice: the ledger marks the
 * day in the same transaction as the event.
 */
export class DailySummary {
  constructor(private readonly ports: DailySummaryPorts) {}

  async run(now: Date): Promise<DailySummaryOutcome> {
    const outcome: DailySummaryOutcome = { sent: 0, failed: 0 };
    let after: StoreId | undefined;
    for (;;) {
      const page = await this.ports.stores.activeStoresAfter(after, SUMMARY_STORE_PAGE);
      for (const store of page) await this.runStore(store, now, outcome);
      if (page.length < SUMMARY_STORE_PAGE) return outcome;
      after = page.at(-1)?.storeId;
    }
  }

  private async runStore(store: SummaryStore, now: Date, outcome: DailySummaryOutcome): Promise<void> {
    try {
      const day = dueSummaryDay(await this.ports.ledger.stateOf(store.scope, store.storeId), now);
      if (day === null) return;
      const [count] = await this.ports.held.counts(store.scope, [store.storeId]);
      if (await this.ports.ledger.send(store.scope, store.storeId, day, count?.heldCount ?? 0)) outcome.sent += 1;
    } catch (error: unknown) {
      outcome.failed += 1;
      this.ports.onFailure(store, error);
    }
  }
}
