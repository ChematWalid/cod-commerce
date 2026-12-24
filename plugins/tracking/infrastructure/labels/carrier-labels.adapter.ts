import { setTimeout as sleep } from 'node:timers/promises';
import { type CarrierCallFailure, CarrierCalls, CarrierWorkerScopes } from '@cod/plugin-carriers';
import { type TenantScope, TRACKING_ERROR_CODES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CARRIER_LABEL_BYTES_MAX, CARRIER_LABELS_BYTES_MAX, carrierLabelsFetchMs } from '../../domain/constants';
import { TrackingRefusalError } from '../../domain/errors';
import type { CarrierLabelRef, CarrierLabels } from '../../domain/ports/labels.port';
import { labelRefused } from './label-refused.log';

const MS_PER_SECOND = 1000;
/** The failures only a person can end; after any other the queue's next run may succeed. */
const HOPELESS: ReadonlySet<CarrierCallFailure['kind']> = new Set([
  'auth',
  'account_missing',
  'credentials_unreadable',
  'business_suspended',
]);

/** A carrier did not give a label this time. */
export class CarrierLabelFault extends Error {
  override readonly name = 'CarrierLabelFault';

  constructor(kind: CarrierCallFailure['kind']) {
    super(`A carrier label was not fetched: ${kind}`);
  }
}

/** The label, or null, reported, for one that is too large by itself or for what the job may still hold. */
function printableOf(label: Uint8Array, bytesLeft: number): Uint8Array | null {
  const bytes = label.byteLength;
  if (bytes <= Math.min(CARRIER_LABEL_BYTES_MAX, bytesLeft)) return label;
  labelRefused({ reason: bytes > CARRIER_LABEL_BYTES_MAX ? 'too_large' : 'job_too_large', bytes });
  return null;
}

/** Refuses the job when its time is over in `waitMs`: another run would ask for every label again, at the account's rate. */
function endAfter(deadline: number, waitMs = 0): void {
  if (Date.now() + waitMs <= deadline) return;
  throw new TrackingRefusalError(TRACKING_ERROR_CODES.CARRIER_LABEL_UNAVAILABLE);
}

/** {@link CarrierLabels} through `CarrierCalls`, a parcel a call so that each PDF is known to be that parcel's. */
@Injectable()
export class CarrierLabelsAdapter implements CarrierLabels {
  constructor(
    private readonly calls: CarrierCalls,
    private readonly scopes: CarrierWorkerScopes,
  ) {}

  async fetch(
    { businessId }: TenantScope,
    refs: readonly CarrierLabelRef[],
  ): Promise<ReadonlyMap<string, Uint8Array | null>> {
    const scope = await this.scopes.of(businessId);
    const files = new Map<string, Uint8Array | null>();
    let bytesLeft = CARRIER_LABELS_BYTES_MAX;
    // shortcut: waits for the account's rate inside one of the few `documents` slots, a job per account if labels queue up
    const deadline = Date.now() + carrierLabelsFetchMs(refs.length);
    for (const ref of refs) {
      while (!files.has(ref.parcel.reference)) {
        endAfter(deadline);
        const answer = await this.ask(scope, ref);
        if (typeof answer !== 'number') {
          const label = printableOf(answer, bytesLeft);
          bytesLeft -= label?.byteLength ?? 0;
          files.set(ref.parcel.reference, label);
          continue;
        }
        endAfter(deadline, answer);
        await sleep(answer);
      }
    }
    return files;
  }

  /** The label, or how many ms to wait when it is not the account's turn. */
  private async ask(scope: TenantScope, { accountId, parcel }: CarrierLabelRef): Promise<Uint8Array | number> {
    const result = await this.calls.call(
      scope,
      accountId,
      async (adapter, account, call) => (await adapter.getLabels?.(account, [parcel], call)) ?? null,
    );
    if (result.ok) {
      if (result.value === null) throw new TrackingRefusalError(TRACKING_ERROR_CODES.CARRIER_LABEL_UNAVAILABLE);
      return result.value;
    }
    const { failure } = result;
    if (failure.kind === 'bucket_empty') return failure.retryAfterSeconds * MS_PER_SECOND;
    if (HOPELESS.has(failure.kind)) throw new TrackingRefusalError(TRACKING_ERROR_CODES.CARRIER_LABEL_UNAVAILABLE);
    throw new CarrierLabelFault(failure.kind);
  }
}
