import type { BusinessId } from '@cod/shared';

/**
 * Who an order export reads and writes as. A request names its business from the tenant guard and reads the list as
 * the session's reach (D3446). The worker has no session: it runs a row the request already allowed (`orders.view-all`
 * on its store, D4203), so it reads that store whole and records the activity for the row's actor.
 */
export interface ExportContext<R> {
  readonly request: R;
  readonly businessId: BusinessId;
  readonly job?: { readonly storeId: string; readonly administratorId: number | null };
}
