import { LATE_AFTER_HOURS, type TenantScope, type TrackingStatus } from '@cod/shared';
import type { LateBusinesses, LateParcels, LateScanSignals } from '../domain/ports/late-scan.port';

const HOUR_MS = 3_600_000;
/** Orders flagged in one transaction. */
const BATCH = 500;

export interface LateScanPorts {
  readonly businesses: LateBusinesses;
  readonly parcels: LateParcels;
  readonly signals: LateScanSignals;
}

export interface LateScanTotals {
  businesses: number;
  flagged: number;
  failed: number;
}

/** No business could be scanned; each failure is already reported. */
export class LateScanFailedError extends Error {
  constructor(failed: number) {
    super(`The late-parcel scan failed for all ${String(failed)} businesses`);
    this.name = 'LateScanFailedError';
  }
}

/**
 * Marks parcels whose stage lasted longer than its threshold (data). Safe to run late and twice: a marked order is
 * not marked again, and a stage change takes the mark off.
 */
export class LateScanService {
  constructor(private readonly ports: LateScanPorts) {}

  /**
   * Every active business, page by page; one that fails is reported and the run goes on.
   *
   * @throws {LateScanFailedError} when every one failed, so the run does not count as a success.
   */
  async run(now: Date): Promise<LateScanTotals> {
    const totals: LateScanTotals = { businesses: 0, flagged: 0, failed: 0 };
    let after: string | undefined;
    do {
      const page = await this.ports.businesses.after(after);
      for (const scope of page.scopes) await this.counted(scope, now, totals);
      after = page.nextAfter;
    } while (after !== undefined);
    if (totals.failed > 0 && totals.businesses === 0) throw new LateScanFailedError(totals.failed);
    return totals;
  }

  private async counted(scope: TenantScope, now: Date, totals: LateScanTotals): Promise<void> {
    try {
      totals.flagged += await this.flagged(scope, now);
      totals.businesses += 1;
    } catch (error: unknown) {
      totals.failed += 1;
      this.ports.signals.failed(scope.businessId, error);
    }
  }

  private async flagged(scope: TenantScope, now: Date): Promise<number> {
    let total = 0;
    for (const [status, hours] of Object.entries(LATE_AFTER_HOURS) as [TrackingStatus, number][]) {
      const batch = { status, before: new Date(now.getTime() - hours * HOUR_MS), at: now, limit: BATCH };
      let count: number;
      do {
        count = await this.ports.parcels.flag(scope, batch);
        total += count;
        this.ports.signals.flagged(status, count);
      } while (count === BATCH);
    }
    return total;
  }
}
