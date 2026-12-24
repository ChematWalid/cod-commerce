import {
  DURABLE_JOB_KINDS,
  durableJobId,
  type ParcelActionKind,
  type ParcelActionStatus,
  type TenantScope,
} from '@cod/shared';
import type { CarrierAdapterRegistry } from './adapter-registry';
import type { ParcelActionRecord } from '../domain/parcel-action';
import type { OrderParcels } from '../domain/ports/dispatch-job.port';
import type { DispatchAccounts } from '../domain/ports/dispatch-request.port';
import type { ParcelActionAnnouncer, ParcelActionJob, ParcelActionStore } from '../domain/ports/parcel-action.port';

/** What {@link ParcelActions} works with; every port joins the caller's transaction. */
export interface ParcelActionsPorts {
  readonly actions: Pick<ParcelActionStore, 'newId' | 'insertAbsent' | 'ofBatch' | 'openOf'>;
  readonly parcels: Pick<OrderParcels, 'byIds'>;
  readonly accounts: Pick<DispatchAccounts, 'shareAll'>;
  readonly adapters: Pick<CarrierAdapterRegistry, 'actionBatchOf'>;
  readonly announcer: ParcelActionAnnouncer;
}

/** Who asks what, of which parcels. */
export interface ParcelActionRequest {
  readonly kind: ParcelActionKind;
  readonly parcelIds: readonly string[];
  /** The administrator who asks; null for a superadmin, who then cannot read the batch back. */
  readonly requestedById: string | null;
}

/** What a request opened. */
export interface StartedParcelActions {
  /** Null when nothing was queued. */
  readonly batchId: string | null;
  /** Parcels left out: one with an open undispatch or validate gets no second one, one being refreshed no other refresh. */
  readonly alreadyOpen: readonly string[];
}

/** One parcel's action as its requester polls it. */
export interface ParcelActionView {
  readonly parcelId: string;
  readonly kind: ParcelActionKind;
  readonly status: ParcelActionStatus;
  readonly code: string | null;
}

/** The queue payload of a group of actions (`pac-<id>`). */
export const parcelActionJobOf = (
  businessId: string,
  { kind, groupId }: Pick<ParcelActionRecord, 'kind' | 'groupId'>,
): ParcelActionJob => ({
  jobId: durableJobId(DURABLE_JOB_KINDS.parcelAction, groupId),
  businessId,
  kind,
  groupId,
});

const viewOf = ({ parcelId, kind, status, code }: ParcelActionRecord): ParcelActionView => ({
  parcelId,
  kind,
  status,
  code,
});

/** Names the group of each next action of an account: the first action's id, until the group has the account's size. */
function groupsOf(sizes: ReadonlyMap<string, number>): (accountId: string, id: string) => string {
  const open = new Map<string, { readonly groupId: string; left: number }>();
  return (accountId, id) => {
    const last = open.get(accountId);
    const group = last !== undefined && last.left > 0 ? last : { groupId: id, left: sizes.get(accountId) ?? 1 };
    group.left -= 1;
    open.set(accountId, group);
    return group.groupId;
  };
}

/**
 * Asks carriers something about parcels they have (D5206, D5214): it only writes rows, and the worker calls the carrier.
 * Who may ask, and for which parcels, is the caller's to check.
 */
export class ParcelActions {
  constructor(private readonly ports: ParcelActionsPorts) {}

  /**
   * Opens an action for each parcel in the caller's transaction, which holds the locks of their orders and then of the
   * parcels; the jobs are queued once it commits. A cancel gets a job of its own; the other kinds share one per carrier
   * account, as far as one call of its adapter reaches. An unknown or foreign id opens nothing.
   */
  async start(
    scope: TenantScope,
    { kind, parcelIds, requestedById }: ParcelActionRequest,
  ): Promise<StartedParcelActions> {
    const { actions, accounts, announcer } = this.ports;
    // The carrier knows a parcel by its number.
    const parcels = (await this.ports.parcels.byIds(scope, parcelIds)).filter((row) => row.trackingNumber !== null);
    // Shared until the commit, so a delete of the account waits and then sees the open actions.
    const shared = await accounts.shareAll(scope, [
      ...new Set(parcels.map(({ carrierAccountId }) => carrierAccountId)),
    ]);
    const batchId = actions.newId();
    const sizes = new Map(shared.map(({ id, system }) => [id, this.ports.adapters.actionBatchOf(kind, system)]));
    const groupOf = groupsOf(sizes);
    const rows = parcels.map(({ id: parcelId, storeId, carrierAccountId }) => {
      const id = actions.newId();
      const groupId = groupOf(carrierAccountId, id);
      return { id, storeId, batchId, groupId, parcelId, carrierAccountId, kind, requestedById };
    });
    await actions.insertAbsent(scope, rows);
    const opened = await actions.ofBatch(scope, batchId);
    const taken = new Set(opened.map(({ parcelId }) => parcelId));
    const alreadyOpen = parcels.map(({ id }) => id).filter((id) => !taken.has(id));
    if (opened.length === 0) return { batchId: null, alreadyOpen };
    const queued = [...new Set(opened.map(({ groupId }) => groupId))];
    await announcer.opened(
      scope,
      queued.map((groupId) => parcelActionJobOf(scope.businessId, { kind, groupId })),
    );
    return { batchId, alreadyOpen };
  }

  /**
   * The actions of a batch, for the administrator who asked for it only; null for another member's, another business's
   * and an unknown one alike. The caller still cuts it to the orders that member reaches today.
   */
  async batch(
    scope: TenantScope,
    batchId: string,
    requestedById: string | null,
  ): Promise<readonly ParcelActionView[] | null> {
    if (requestedById === null) return null;
    const rows = await this.ports.actions.ofBatch(scope, batchId);
    return rows[0]?.requestedById === requestedById ? rows.map(viewOf) : null;
  }

  /** The open actions of these parcels, all kinds. */
  async openFor(scope: TenantScope, parcelIds: readonly string[]): Promise<readonly ParcelActionView[]> {
    return (await this.ports.actions.openOf(scope, parcelIds)).map(viewOf);
  }
}
