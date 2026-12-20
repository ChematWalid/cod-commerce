import type { AssignmentMode, AssignmentReason, AssignmentRuleView } from '@cod/shared';
import type { MemberSkipReason } from './constants';
import { skipReasonOf } from './eligibility';
import type { Candidate } from './pickers';
import { pickEvenly, pickInTurn } from './pickers';
import type { AssignableMember } from './ports/assignable-members.port';
import type { OrderFacts } from './rule-match';
import { ruleMatches } from './rule-match';

/** Everything one automatic pick reads, all of the order's business (D4409). */
export interface DecideInput {
  readonly mode: AssignmentMode;
  readonly order: OrderFacts;
  readonly members: readonly AssignableMember[];
  /** Open orders per administrator id; a missing id has none. */
  readonly openCounts: ReadonlyMap<string, number>;
  /** The business's rules, any order: the pick sorts them by position. */
  readonly rules: readonly AssignmentRuleView[];
  /** Administrator ids of the order managers of the order's products. */
  readonly productManagerIds: readonly string[];
  /** The in-turn pointer: the administrator id that took the last in-turn order. */
  readonly pointer: string | null;
  /** The current assignee, never picked again (reclaim). */
  readonly exclude?: string;
}

/** The outcome of a pick; `assigneeId` null leaves the order unassigned. `pointer` is the value to save. */
export interface Decision {
  readonly assigneeId: string | null;
  readonly reason: AssignmentReason | null;
  readonly ruleId: string | null;
  readonly skips: readonly MemberSkipReason[];
  readonly pointer: string | null;
}

interface Step {
  readonly candidates: readonly Candidate[];
  readonly reason: AssignmentReason | null;
  readonly ruleId: string | null;
}

const among = (eligible: readonly Candidate[], ids: readonly string[]): Candidate[] =>
  eligible.filter(({ administratorId }) => ids.includes(administratorId));

/** The members who may take the order, and why each other one may not (the excluded assignee is neither). */
function sortMembers(input: DecideInput): { eligible: Candidate[]; skips: MemberSkipReason[] } {
  const eligible: Candidate[] = [];
  const skips: MemberSkipReason[] = [];
  for (const member of input.members) {
    if (member.administratorId === input.exclude) continue;
    const openCount = input.openCounts.get(member.administratorId) ?? 0;
    const skip = skipReasonOf(member, input.order.storeId, openCount);
    if (skip === null) eligible.push({ administratorId: member.administratorId, openCount });
    else skips.push(skip);
  }
  return { eligible, skips };
}

/** Rules first, then product managers, then the whole team (D4409); a step with no eligible candidate falls through. */
function firstStep(input: DecideInput, eligible: readonly Candidate[]): Step {
  const rules = input.rules.filter((rule) => rule.enabled).toSorted((a, b) => a.position - b.position);
  for (const rule of rules) {
    const targets = among(eligible, rule.targetIds);
    if (targets.length > 0 && ruleMatches(rule, input.order))
      return { candidates: targets, reason: 'rule', ruleId: rule.id };
  }
  const managers = among(eligible, input.productManagerIds);
  if (managers.length > 0) return { candidates: managers, reason: 'product-manager', ruleId: null };
  return { candidates: eligible, reason: input.mode === 'in-turn' ? 'in-turn' : 'evenly', ruleId: null };
}

/**
 * Who gets a new or reclaimed order (D4409). Mode `nobody` assigns no one, rules and managers included. Otherwise only
 * eligible members of `input.members` are candidates, so a rule target or manager outside the business is never picked;
 * Evenly picks the fewest open, In turn the next id after the pointer and moves it.
 */
export function decideAssignee(input: DecideInput): Decision {
  const unassigned = { assigneeId: null, reason: null, ruleId: null, pointer: input.pointer };
  if (input.mode === 'nobody') return { ...unassigned, skips: [] };
  const { eligible, skips } = sortMembers(input);
  const step = firstStep(input, eligible);
  const picked = input.mode === 'in-turn' ? pickInTurn(step.candidates, input.pointer) : pickEvenly(step.candidates);
  if (picked === undefined) return { ...unassigned, skips };
  const pointer = input.mode === 'in-turn' ? picked.administratorId : input.pointer;
  return { assigneeId: picked.administratorId, reason: step.reason, ruleId: step.ruleId, skips, pointer };
}
