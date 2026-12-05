import type { CancelReasonDto } from '../dto';

/** "Use suggested reasons" is offered only to a business that never had a reason (second-pass.md "Status settings"). */
export const canSeedSuggested = (reasons: readonly CancelReasonDto[]): boolean => reasons.length === 0;
