import type { AssigneeState, AssignmentMode } from './constants';

/** One member row of the summary: every picker (rules, bulk assign, order page) reads these (D4408). */
export interface AssignmentSummaryMember {
  readonly administratorId: string;
  readonly memberId: string;
  readonly name: string | null;
  readonly openOrders: number;
  readonly maxOpenOrders: number | null;
  readonly state: AssigneeState;
}

/** `GET /orders/assignment-settings/summary`. */
export interface AssignmentSummary {
  readonly mode: AssignmentMode;
  readonly unassignedOpen: number;
  readonly flagged: number;
  readonly members: readonly AssignmentSummaryMember[];
}
