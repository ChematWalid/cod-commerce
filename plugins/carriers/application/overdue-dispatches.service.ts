import { OVERDUE_RUN_PARCELS } from '../domain/constants';
import type { DispatchSignals } from '../domain/ports/dispatch-job.port';
import type { OverdueParcel, OverdueParcels } from '../domain/ports/overdue-dispatch.port';
import type { WorkerScopes } from '../domain/ports/price-sync.port';
import type { RunDispatchService } from './run-dispatch.service';

export interface OverdueDispatchPorts {
  readonly due: OverdueParcels;
  readonly scopes: WorkerScopes;
  readonly runner: Pick<RunDispatchService, 'endOverdue'>;
  readonly signals: Pick<DispatchSignals, 'giveUpFailed'>;
  readonly now: () => Date;
}

export class OverdueDispatches {
  constructor(private readonly ports: OverdueDispatchPorts) {}

  async endAll(): Promise<{ ended: number }> {
    const now = this.ports.now();
    let ended = 0;
    let after: OverdueParcel | undefined;
    while (ended < OVERDUE_RUN_PARCELS) {
      const page = await this.ports.due.overdue({ now, after, limit: OVERDUE_RUN_PARCELS - ended });
      for (const parcel of page) if (await this.end(parcel)) ended += 1;
      after = page.at(-1);
      if (after === undefined) break;
    }
    return { ended };
  }

  private async end({ id, businessId }: OverdueParcel): Promise<boolean> {
    try {
      return await this.ports.runner.endOverdue(await this.ports.scopes.of(businessId), id);
    } catch (error: unknown) {
      const why = error instanceof Error ? error.name : 'unknown';
      this.ports.signals.giveUpFailed({ businessId, parcelId: id, error: why });
      return false;
    }
  }
}
