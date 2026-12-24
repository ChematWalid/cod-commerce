import {
  CarrierAccounts,
  type CarrierCallFailure,
  CarrierCalls,
  type ParcelRecord,
  parcelRefOf,
  waitOf,
} from '@cod/plugin-carriers';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { PollAnswer, StatusSource } from '../../domain/ports/poll.port';

/** The carrier was asked and gave nothing; every other failure is the account's, or ours. */
const IN_VAIN: ReadonlySet<CarrierCallFailure['kind']> = new Set(['unavailable', 'no_answer']);

function answerOf(failure: CarrierCallFailure): PollAnswer {
  const why = failure.kind;
  if ('retryAfterSeconds' in failure) return { kind: 'paused', seconds: waitOf(failure.retryAfterSeconds), why };
  return { kind: IN_VAIN.has(why) ? 'failed' : 'skipped', why };
}

/** {@link StatusSource} through the one guarded way to call a carrier, with the account's own credentials. */
@Injectable()
export class CarrierStatusSource implements StatusSource<ParcelRecord> {
  constructor(
    private readonly calls: CarrierCalls,
    private readonly accounts: CarrierAccounts,
  ) {}

  batchOf(system: string): number | undefined {
    return this.accounts.pollBatchOf(system);
  }

  async ask(scope: TenantScope, accountId: string, parcels: readonly ParcelRecord[]): Promise<PollAnswer> {
    const result = await this.calls.call(
      scope,
      accountId,
      async (adapter, account, call) =>
        (await adapter.getStatuses?.(
          account,
          parcels.map((parcel) => parcelRefOf(parcel, account)),
          call,
        )) ?? [],
    );
    return result.ok ? { kind: 'answered', events: result.value } : answerOf(result.failure);
  }
}
