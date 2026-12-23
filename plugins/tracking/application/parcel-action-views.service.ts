import { type ParcelActionBatch, type ParcelActionResult, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { ActionParcels, ActionReach, QueuedActions } from '../domain/ports/parcel-actions.port';

/** What a member polls while the carriers answer. */
export class ParcelActionViewsService<Ctx> {
  constructor(
    private readonly reach: ActionReach<Ctx>,
    private readonly queued: Pick<QueuedActions, 'batch'>,
    private readonly parcels: Pick<ActionParcels, 'byIds'>,
  ) {}

  /**
   * The batch, for the member who asked for it and only of the orders they still reach (M12).
   *
   * @throws {TrackingRefusalError} `batch-not-found` for anyone else's and an unknown one alike.
   */
  async batch(ctx: Ctx, batchId: string): Promise<ParcelActionBatch> {
    const requester = await this.reach.requesterOf(ctx);
    return this.reach.run(ctx, 'read', async (reached) => {
      const actions = await this.queued.batch(reached.scope, batchId, requester);
      if (actions === null) throw new TrackingRefusalError(C.BATCH_NOT_FOUND);
      const parcels = await this.parcels.byIds(
        reached.scope,
        actions.map(({ parcelId }) => parcelId),
      );
      const orderOf = new Map(parcels.map(({ id, codOrderId }) => [id, codOrderId]));
      const reachable = await reached.of([...orderOf.values()]);
      const results = actions.flatMap(({ parcelId, status, code }): ParcelActionResult[] => {
        const id = orderOf.get(parcelId);
        if (id === undefined || !reachable.has(id)) return [];
        return [{ id, status, ...(code === null ? {} : { code }) }];
      });
      return { batchId, results };
    });
  }
}
