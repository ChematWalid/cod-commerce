import type { AssignmentHow, AssignmentReason } from '@cod/shared';
import type { OrderDetailDto } from '../dto';

/**
 * How each reason reads, as a catalogue id (never the code), and whether the sentence ends with who did it ("Manually
 * by Amina"). Typed on the shared reasons, so a new reason without words does not compile.
 */
export const REASON_PRESENTATION: Readonly<Record<AssignmentReason, { messageId: string; byActor: boolean }>> = {
  evenly: { messageId: 'order-ops.assignment-reason-evenly', byActor: false },
  'in-turn': { messageId: 'order-ops.assignment-reason-in-turn', byActor: false },
  rule: { messageId: 'order-ops.assignment-reason-rule', byActor: false },
  'product-manager': { messageId: 'order-ops.assignment-reason-product-manager', byActor: false },
  creator: { messageId: 'order-ops.assignment-reason-creator', byActor: true },
  manual: { messageId: 'order-ops.assignment-reason-manual', byActor: true },
  unassigned: { messageId: 'order-ops.assignment-reason-unassigned', byActor: true },
  reclaim: { messageId: 'order-ops.assignment-reason-reclaim', byActor: false },
  'reclaim-kept': { messageId: 'order-ops.assignment-reason-reclaim-kept', byActor: false },
};

/** The catalogue id of each way an assignee was set. */
export const HOW_MESSAGE_IDS: Readonly<Record<AssignmentHow, string>> = {
  auto: 'order-ops.assignment-how-auto',
  manual: 'order-ops.assignment-how-manual',
};

/** Said when the server names a reason or way this page does not know (a newer server): never the raw code. */
export const UNKNOWN_REASON_ID = 'order-ops.assignment-reason-unknown';
export const UNKNOWN_HOW_ID = 'order-ops.assignment-how-unknown';

/** A reason as words: its message and, when it is a person's doing ("by"), whose; `null` when not on the page. */
export interface ReasonText {
  readonly messageId: string;
  /** The sentence ends with the person who did it. */
  readonly byActor: boolean;
  readonly actor: string | null;
}

/** Nobody (`null`), or someone whose name the page may not hold (`name` null). */
export type PersonRef = { readonly name: string | null } | null;

/** One line of the history, names resolved from the page's people. */
export interface HistoryEntry {
  readonly key: string;
  readonly at: string;
  readonly from: PersonRef;
  readonly to: PersonRef;
  readonly howId: string;
  readonly reason: ReasonText;
}

/** What the assignment panel shows, ready to render. */
export interface AssignmentPanelView {
  readonly assignee: PersonRef;
  /** How the current assignee came to hold it; `null` for an order never assigned. */
  readonly headline: ReasonText | null;
  readonly ruleId: string | null;
  readonly hops: number;
  readonly flagged: boolean;
  readonly history: readonly HistoryEntry[];
}

const UNKNOWN_REASON: ReasonText = { messageId: UNKNOWN_REASON_ID, byActor: false, actor: null };

const has = <T extends object>(table: T, key: string): key is Extract<keyof T, string> => Object.hasOwn(table, key);

/** The words of a reason code; an unknown code reads as the generic sentence. */
export function reasonTextOf(reason: string, actor: string | null): ReasonText {
  if (!has(REASON_PRESENTATION, reason)) return UNKNOWN_REASON;
  const { messageId, byActor } = REASON_PRESENTATION[reason];
  return { messageId, byActor, actor: byActor ? actor : null };
}

/** The catalogue id of a way (`auto`, `manual`); an unknown way reads as the generic one. */
export const howIdOf = (how: string): string => (has(HOW_MESSAGE_IDS, how) ? HOW_MESSAGE_IDS[how] : UNKNOWN_HOW_ID);

/** The panel's content from the order page's read: names come from `people`, the newest change says how it got here. */
export function assignmentPanelOf(order: OrderDetailDto): AssignmentPanelView {
  const names = new Map(order.people.map((person) => [person.id, person.name]));
  const nameOf = (id: string | null): string | null => (id === null ? null : (names.get(id) ?? null));
  const personOf = (id: string | null): PersonRef => (id === null ? null : { name: nameOf(id) });
  const { assignment } = order;
  const [latest] = assignment.history;
  return {
    assignee: personOf(order.assigneeId),
    headline: assignment.reason === null ? null : reasonTextOf(assignment.reason, nameOf(latest?.actorId ?? null)),
    ruleId: assignment.ruleId,
    hops: assignment.hops,
    flagged: assignment.flagged,
    history: assignment.history.map((change, index) => ({
      key: `${change.at}-${String(index)}`,
      at: change.at,
      from: personOf(change.fromAssigneeId),
      to: personOf(change.toAssigneeId),
      howId: howIdOf(change.how),
      reason: reasonTextOf(change.reason, nameOf(change.actorId)),
    })),
  };
}
