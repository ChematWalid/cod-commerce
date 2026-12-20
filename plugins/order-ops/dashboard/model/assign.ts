import {
  ASSIGN_OUTCOMES,
  type AssignOutcome,
  type AssignResult,
  type AssignmentSummaryMember,
  type AssigneeState,
} from '@cod/shared';
import { EDIT_KEY, TEAM_VIEW_KEY, VIEW_ALL_KEY } from '../constants';

/** The picker's value for "no assignee"; a member's id is never this (ids are numeric text). */
export const UNASSIGN_CHOICE = 'unassign';

const TARGET_REFUSED_STATUS = 422;
const FORBIDDEN_STATUS = 403;

/**
 * Assigning needs `orders.edit` and every order of the store (`orders.view-all`): managers only (R1); the picker's
 * member list needs `team.members.view`, as the detail's `assign` action does (D4419).
 */
export const canAssignOf = (held: ReadonlySet<string>): boolean =>
  held.has(EDIT_KEY) && held.has(VIEW_ALL_KEY) && held.has(TEAM_VIEW_KEY);

/** The `POST /orders/assignee` body (the API's `AssignRequest`, ids as plain text, which the server checks). */
export interface AssignBody {
  readonly orderIds: string[];
  readonly assigneeId: string | null;
}

/** The body for the picker's choice. */
export const assignBodyOf = (orderIds: readonly string[], choice: string): AssignBody => ({
  orderIds: [...orderIds],
  assigneeId: choice === UNASSIGN_CHOICE ? null : choice,
});

/** The members a picker offers: everyone not inactive, narrowed by the search text on the name. */
export function pickableMembers(
  members: readonly AssignmentSummaryMember[],
  search: string,
): readonly AssignmentSummaryMember[] {
  const needle = search.trim().toLowerCase();
  return members.filter(
    (member) => member.state !== 'inactive' && (needle === '' || (member.name ?? '').toLowerCase().includes(needle)),
  );
}

/** The state name and the sentence that explains it, for a member who is not simply available (D4408). */
export interface MemberHint {
  readonly stateId: string;
  readonly hintId: string;
}

/** The hint of each member state; an eligible member needs none, an inactive one is not offered. */
export const MEMBER_HINTS: Readonly<Record<AssigneeState, MemberHint | undefined>> = {
  eligible: undefined,
  'at-limit': { stateId: 'order-ops.assign-state-at-limit', hintId: 'order-ops.assign-state-at-limit-hint' },
  paused: { stateId: 'order-ops.assign-state-paused', hintId: 'order-ops.assign-state-paused-hint' },
  inactive: undefined,
};

/** The catalogue id of each outcome's name in the result. */
export const OUTCOME_LABEL_IDS: Readonly<Record<AssignOutcome, string>> = {
  assigned: 'order-ops.assign-outcome-assigned',
  unchanged: 'order-ops.assign-outcome-unchanged',
  refused: 'order-ops.assign-outcome-refused',
  'not-found': 'order-ops.assign-outcome-not-found',
  failed: 'order-ops.assign-outcome-failed',
};

/** What an assign did: the orders per outcome, and the ones to keep ticked because they were not assigned. */
export interface AssignTally {
  readonly counts: Readonly<Record<AssignOutcome, number>>;
  readonly retryIds: readonly string[];
}

/** The tally of a bulk assign's answer; `retryIds` are the refused, missing and failed orders. */
export function assignTallyOf(result: AssignResult): AssignTally {
  const counts = Object.fromEntries(
    ASSIGN_OUTCOMES.map((outcome) => [outcome, result.results.filter((row) => row.outcome === outcome).length]),
  ) as Record<AssignOutcome, number>;
  const retry = new Set<AssignOutcome>(['refused', 'not-found', 'failed']);
  return {
    counts,
    retryIds: result.results.filter((row) => retry.has(row.outcome)).map((row) => row.orderId),
  };
}

/** The outcomes to list in the result: "Assigned" always, any other only when it happened. */
export const shownOutcomesOf = (tally: AssignTally): readonly AssignOutcome[] =>
  ASSIGN_OUTCOMES.filter((outcome) => outcome === 'assigned' || tally.counts[outcome] > 0);

const hasStatus = (error: unknown, status: number): boolean =>
  typeof error === 'object' && error !== null && 'status' in error && error.status === status;

/** Whether a failed call was the server refusing the chosen member (422): not eligible, or not of this business. */
export const isTargetRefused = (error: unknown): boolean => hasStatus(error, TARGET_REFUSED_STATUS);

/** Whether the team read was refused for lack of permission (403). */
export const isForbidden = (error: unknown): boolean => hasStatus(error, FORBIDDEN_STATUS);
