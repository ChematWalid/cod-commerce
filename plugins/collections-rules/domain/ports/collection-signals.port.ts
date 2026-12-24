export const MEMBERSHIP_OUTCOMES = ['recomputed', 'skipped', 'parked', 'failed'] as const;
export type MembershipOutcome = (typeof MEMBERSHIP_OUTCOMES)[number];
export const RECOMPUTE_OUTCOMES = ['done', 'skipped', 'failed', 'dropped'] as const;
export type RecomputeOutcome = (typeof RECOMPUTE_OUTCOMES)[number];
export const VERSION_CHECK_OUTCOMES = ['done', 'failed'] as const;
export type VersionCheckOutcome = (typeof VERSION_CHECK_OUTCOMES)[number];

/** The collections signals (issue 551). No method throws for a failed recorder. */
export interface CollectionSignalsPort {
  membershipEvent(outcome: MembershipOutcome): void;
  /** `errorCode` goes to the log line of a failed or dropped store reconcile, with its job id. */
  recomputed(outcome: RecomputeOutcome, jobId: string, errorCode?: string): void;
  versionCheck(outcome: VersionCheckOutcome): void;
  /** Runs one store reconcile in its span, timed. */
  recomputeStore<T>(run: () => Promise<T>): Promise<T>;
}
