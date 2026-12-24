import { setTimeout as sleep } from 'node:timers/promises';
import { type CarrierCallFailure, CarrierCalls, CarrierWorkerScopes } from '@cod/plugin-carriers';
import {
  type CarrierAdapter,
  CarrierAnswerTooLargeError,
  PARCEL_ACTION_ERROR_CODES,
  type TenantScope,
  TRACKING_ERROR_CODES,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CARRIER_LABEL_BYTES_MAX, CARRIER_LABELS_BYTES_MAX, carrierLabelsFetchMs } from '../../domain/constants';
import { TrackingRefusalError } from '../../domain/errors';
import type { CarrierLabelRef, CarrierLabels, FetchedLabels } from '../../domain/ports/labels.port';
import { labelRefused } from './label-refused.log';

const MS_PER_SECOND = 1000;
const { AUTH_FAILED } = PARCEL_ACTION_ERROR_CODES;
const { CARRIER_LABEL_UNAVAILABLE, LABELS_FAILED } = TRACKING_ERROR_CODES;

type LabelAsk = Parameters<NonNullable<CarrierAdapter['getLabels']>>;

/** A parcel whose label cannot be had. */
interface NoLabel {
  readonly why: FetchedLabels['missing'];
}

/** The failures of an account that only a person can end; after any other the queue's next run may succeed. */
const HOPELESS: ReadonlyMap<CarrierCallFailure['kind'], NoLabel> = new Map<CarrierCallFailure['kind'], NoLabel>([
  ['auth', { why: AUTH_FAILED }],
  ['credentials_unreadable', { why: AUTH_FAILED }],
  ['account_missing', { why: null }],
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

/** The adapter's answer; null for one too large to read, as for one that is no PDF. */
async function labelOf(adapter: CarrierAdapter, ...asked: LabelAsk): Promise<Uint8Array | null> {
  try {
    return (await adapter.getLabels?.(...asked)) ?? null;
  } catch (error: unknown) {
    if (!(error instanceof CarrierAnswerTooLargeError)) throw error;
    labelRefused({ reason: 'too_large' });
    return null;
  }
}

/** {@link CarrierLabels} through `CarrierCalls`, a parcel a call so that each PDF is known to be that parcel's. */
@Injectable()
export class CarrierLabelsAdapter implements CarrierLabels {
  constructor(
    private readonly calls: CarrierCalls,
    private readonly scopes: CarrierWorkerScopes,
  ) {}

  async fetch({ businessId }: TenantScope, refs: readonly CarrierLabelRef[], isLast: boolean): Promise<FetchedLabels> {
    const scope = await this.scopes.of(businessId);
    const files = new Map<string, Uint8Array | null>();
    const reasons = new Set<FetchedLabels['missing']>();
    let bytesLeft = CARRIER_LABELS_BYTES_MAX;
    // shortcut: waits for the account's rate inside one of the few `documents` slots, a job per account if labels queue up
    const deadline = Date.now() + carrierLabelsFetchMs(refs.length);
    for (const ref of refs) {
      const answer = await this.inTime(scope, ref, { deadline, isLast });
      if ('why' in answer) reasons.add(answer.why);
      const label = 'why' in answer ? null : printableOf(answer, bytesLeft);
      bytesLeft -= label?.byteLength ?? 0;
      files.set(ref.parcel.reference, label);
    }
    return { files, missing: [AUTH_FAILED, LABELS_FAILED].find((why) => reasons.has(why)) ?? null };
  }

  /**
   * The label once it is the account's turn. When the job's time is over the parcel goes without: another run would ask
   * for every label again, at the account's rate.
   */
  private async inTime(
    scope: TenantScope,
    ref: CarrierLabelRef,
    { deadline, isLast }: { readonly deadline: number; readonly isLast: boolean },
  ): Promise<Uint8Array | NoLabel> {
    while (Date.now() <= deadline) {
      const answer = await this.ask(scope, ref, isLast);
      if (typeof answer !== 'number') return answer;
      if (Date.now() + answer > deadline) break;
      await sleep(answer);
    }
    return { why: LABELS_FAILED };
  }

  /** The label, why there is none, or how many ms to wait when it is not the account's turn. */
  private async ask(
    scope: TenantScope,
    { accountId, parcel }: CarrierLabelRef,
    isLast: boolean,
  ): Promise<Uint8Array | NoLabel | number> {
    const result = await this.calls.call(scope, accountId, (adapter, account, call) =>
      labelOf(adapter, account, [parcel], call),
    );
    if (result.ok) return result.value ?? { why: null };
    const { failure } = result;
    if (failure.kind === 'bucket_empty') return failure.retryAfterSeconds * MS_PER_SECOND;
    if (failure.kind === 'business_suspended') throw new TrackingRefusalError(CARRIER_LABEL_UNAVAILABLE);
    const hopeless = HOPELESS.get(failure.kind);
    if (hopeless !== undefined) return hopeless;
    if (isLast) return { why: LABELS_FAILED };
    throw new CarrierLabelFault(failure.kind);
  }
}
