import type { BusinessId, ParcelStatusEvent, TenantScope, TrackingStatus } from '@cod/shared';

/** The carrier account one poll asks about. */
export interface PolledAccount {
  readonly accountId: string;
  readonly businessId: BusinessId;
  readonly system: string;
}

/** The accounts, of every business, whose carrier is polled, page by page. */
export interface PollableAccounts {
  pollable(after: string, limit: number): Promise<readonly PolledAccount[]>;
}

/** Hands an account to a worker; a second one for the same `tick` is dropped. */
export interface PollQueue {
  add(account: PolledAccount, tick: Date): Promise<void>;
}

/** A parcel as polling reads it. */
export interface PolledParcel {
  readonly id: string;
  readonly trackingNumber: string | null;
  readonly trackingStatus: TrackingStatus | null;
  readonly lastEventAt: Date | null;
  readonly failedChecks: number;
  readonly unknownChecks: number;
}

/** What a check leaves on the parcel. */
export interface PollMark {
  readonly nextCheckAt?: Date | null;
  readonly lastCheckedAt?: Date;
  readonly failedChecks?: number;
  readonly unknownChecks?: number;
  readonly carrierDeletedAt?: Date;
  readonly checksStoppedAt?: Date;
}

export interface DueChecks {
  readonly now: Date;
  readonly limit: number;
  readonly endedSince: Date;
}

/** The parcels of the accounts, in the caller's scope. */
export interface PolledParcels<Parcel extends PolledParcel> {
  /** Never one that ended before `endedSince`. In the caller's transaction. */
  claimDue(
    scope: TenantScope,
    accountId: string,
    due: DueChecks & { readonly until: Date },
  ): Promise<readonly Parcel[]>;
  /** Those due that ended before `endedSince`, locked. In the caller's transaction. */
  endedBefore(scope: TenantScope, accountId: string, due: DueChecks): Promise<readonly Pick<Parcel, 'id'>[]>;
  byIds(scope: TenantScope, ids: readonly string[]): Promise<readonly Parcel[]>;
  update(scope: TenantScope, id: string, mark: PollMark): Promise<void>;
  /** The same mark on every one of `ids`. */
  updateAll(scope: TenantScope, ids: readonly string[], mark: PollMark): Promise<void>;
}

/**
 * What the carrier said of the parcels. `paused`: not asked, or asked too often, so the parcels are due again after
 * `seconds`. `skipped`: not asked, for a reason that is the account's. `failed`: asked in vain.
 */
export type PollAnswer =
  | { readonly kind: 'answered'; readonly events: readonly ParcelStatusEvent[] }
  | { readonly kind: 'paused'; readonly seconds: number; readonly why: string }
  | { readonly kind: 'skipped' | 'failed'; readonly why: string };

/** Asks an account's carrier where parcels are. */
export interface StatusSource<Parcel extends PolledParcel> {
  ask(scope: TenantScope, accountId: string, parcels: readonly Parcel[]): Promise<PollAnswer>;
  /** The most parcels one question to `system` may name; undefined when its adapter does not say. */
  batchOf(system: string): number | undefined;
}

/** What one check of a parcel came to. */
export type PolledResult = 'moved' | 'same' | 'missing' | 'unknown' | 'gone' | 'failed';

/** Where polling reports; it never throws. */
export interface PollSignals {
  /** Runs one question and what follows from it as a span. */
  polling<T>(work: () => Promise<T>): Promise<T>;
  asked(poll: { readonly account: PolledAccount; readonly result: PollAnswer['kind']; readonly why: string }): void;
  checked(system: string, result: PolledResult): void;
  /** Our own fault on one parcel; the others go on. */
  faulted(fault: { readonly account: PolledAccount; readonly parcelId: string; readonly error: string }): void;
}
