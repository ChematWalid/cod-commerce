import retention from '../data/retention.json';
import type { SettledParcelActions } from '../domain/ports/parcel-action.port';

const DAY_MS = 86_400_000;
const BATCH = 1_000;

/**
 * Deletes the parcel actions that ended longer ago than their days (data): their requester stopped polling long since,
 * and the parcel's own history keeps what came of them. Safe to run late and twice.
 */
export class ParcelActionPurge {
  constructor(private readonly actions: SettledParcelActions) {}

  /** Every business's, batch by batch; an open action is never deleted, however old. */
  async run(now: Date): Promise<{ deleted: number }> {
    const before = new Date(now.getTime() - retention.parcelActionDays * DAY_MS);
    let deleted = 0;
    let batch: number;
    do {
      batch = await this.actions.deleteSettledBefore(before, BATCH);
      deleted += batch;
    } while (batch === BATCH);
    return { deleted };
  }
}
