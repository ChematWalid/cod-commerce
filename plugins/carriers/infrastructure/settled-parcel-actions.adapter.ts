import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SettledParcelActions } from '../domain/ports/parcel-action.port';
import { ParcelActionRepository } from './parcel-action.repository';
import { ParcelActionScan } from './parcel-action.scan';

/** {@link SettledParcelActions}: found across businesses, deleted in each one's own scope. */
@Injectable()
export class SettledParcelActionsAdapter implements SettledParcelActions {
  constructor(
    private readonly scan: ParcelActionScan,
    private readonly actions: ParcelActionRepository,
  ) {}

  async deleteSettledBefore(before: Date, limit: number): Promise<number> {
    const idsOf = new Map<string, string[]>();
    for (const { id, businessId } of await this.scan.settledBefore(before, limit)) {
      idsOf.set(businessId, [...(idsOf.get(businessId) ?? []), id]);
    }
    let deleted = 0;
    for (const [businessId, ids] of idsOf) {
      deleted += await this.actions.deleteSettled({ businessId: toBusinessId(businessId) }, ids);
    }
    return deleted;
  }
}
