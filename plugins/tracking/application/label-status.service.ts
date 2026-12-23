import { TRACKING_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { LabelledOrders, LabelLookup } from '../domain/ports/label-status.port';
import type { ActionReach } from '../domain/ports/parcel-actions.port';

/** A member's own label on dispatched parcels, several at once and all or none. */
export class LabelStatusService<Ctx> {
  constructor(
    private readonly reach: ActionReach<Ctx>,
    private readonly labels: LabelLookup,
    private readonly orders: LabelledOrders,
  ) {}

  /** @throws {TrackingRefusalError} for a status that is not the business's active label, or an order out of reach. */
  set(ctx: Ctx, ids: readonly string[], statusId: string | null): Promise<{ updated: number }> {
    return this.reach.run(ctx, 'label', async (reached) => {
      const { scope } = reached;
      if (statusId !== null) await this.usable(scope, statusId);
      const found = await reached.of(ids);
      if (found.size !== ids.length || !(await this.orders.label(scope, ids, statusId))) {
        throw new TrackingRefusalError(C.NOT_FOUND);
      }
      return { updated: ids.length };
    });
  }

  private async usable(scope: TenantScope, statusId: string): Promise<void> {
    const status = await this.labels.find(scope, statusId);
    if (status === null) throw new TrackingRefusalError(C.LABEL_STATUS_NOT_FOUND);
    if (status.kind !== 'label' || !status.isActive) throw new TrackingRefusalError(C.LABEL_STATUS_UNUSABLE);
  }
}
