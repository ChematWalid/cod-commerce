import {
  type AssignmentRuleDraft,
  assignmentRuleDraftSchema,
  type AssignmentRuleView,
  type AssignmentSummaryMember,
} from '@cod/shared';

/** A rule as the dialog's fields hold it; the amount stays text until saved. */
export interface RuleForm {
  readonly name: string;
  readonly enabled: boolean;
  readonly storeIds: readonly string[];
  readonly wilayaCodes: readonly string[];
  readonly sources: readonly string[];
  readonly totalAbove: string;
  readonly targetIds: readonly string[];
}

/** A message of the form: `conditions` is the "at least one condition" error. */
export type RuleFormErrors = Readonly<Partial<Record<'name' | 'conditions' | 'totalAbove' | 'targets', string>>>;

/** A new rule: enabled, with nothing chosen yet. */
export const EMPTY_RULE_FORM: RuleForm = {
  name: '',
  enabled: true,
  storeIds: [],
  wilayaCodes: [],
  sources: [],
  totalAbove: '',
  targetIds: [],
};

/** The form of a stored rule. */
export const formOfRule = ({ name, enabled, conditions, targetIds }: AssignmentRuleView): RuleForm => ({
  name,
  enabled,
  storeIds: conditions.storeIds ?? [],
  wilayaCodes: conditions.wilayaCodes ?? [],
  sources: conditions.sources ?? [],
  totalAbove: conditions.totalAbove === undefined ? '' : String(conditions.totalAbove),
  targetIds,
});

const isAmount = (text: string): boolean => /^\d+$/u.test(text.trim());

/** What the form says wrong, before anything is sent; the server checks stores and targets against the business. */
export function ruleErrorsOf(form: RuleForm): RuleFormErrors {
  const hasAmount = form.totalAbove.trim() !== '';
  const hasCondition = form.storeIds.length + form.wilayaCodes.length + form.sources.length > 0 || hasAmount;
  return {
    ...(form.name.trim() === '' && { name: 'distribution.error-rule-name' }),
    ...(hasAmount && !isAmount(form.totalAbove) && { totalAbove: 'distribution.error-total' }),
    ...(!hasCondition && { conditions: 'distribution.error-rule-conditions' }),
    ...(form.targetIds.length === 0 && { targets: 'distribution.error-rule-targets' }),
  };
}

/** The draft a form with no errors stands for; `null` when the shared schema still refuses it. */
export function draftOfRuleForm(form: RuleForm): AssignmentRuleDraft | null {
  if (Object.keys(ruleErrorsOf(form)).length > 0) return null;
  const parsed = assignmentRuleDraftSchema.safeParse({
    name: form.name,
    enabled: form.enabled,
    conditions: {
      ...(form.storeIds.length > 0 && { storeIds: form.storeIds }),
      ...(form.wilayaCodes.length > 0 && { wilayaCodes: form.wilayaCodes }),
      ...(form.sources.length > 0 && { sources: form.sources }),
      ...(form.totalAbove.trim() !== '' && { totalAbove: Number(form.totalAbove) }),
    },
    targetIds: form.targetIds,
  });
  return parsed.success ? parsed.data : null;
}

/** The draft of a stored rule with `enabled` flipped: the switch's write. */
export const draftWithEnabled = ({ name, conditions, targetIds }: AssignmentRuleView, enabled: boolean) => ({
  name,
  enabled,
  conditions,
  targetIds,
});

/** One part of the plain sentence about a rule: what it checks and the values, for the page to word. */
export interface Clause {
  readonly kind: 'stores' | 'wilayas' | 'sources' | 'total';
  readonly values: readonly string[];
}

/** The conditions of a rule in the order the sentence reads: stores, wilayas, sources, total. Values are as stored. */
export function clausesOf({ conditions }: Pick<AssignmentRuleView, 'conditions'>): readonly Clause[] {
  const { storeIds, wilayaCodes, sources, totalAbove } = conditions;
  return [
    ...(storeIds === undefined ? [] : [{ kind: 'stores', values: storeIds } as const]),
    ...(wilayaCodes === undefined ? [] : [{ kind: 'wilayas', values: wilayaCodes } as const]),
    ...(sources === undefined ? [] : [{ kind: 'sources', values: sources } as const]),
    ...(totalAbove === undefined ? [] : [{ kind: 'total', values: [String(totalAbove)] } as const]),
  ];
}

/** A target as the page shows it: the member's name, or `null` for an id the team list does not hold. */
export interface TargetView {
  readonly id: string;
  readonly name: string | null;
}

/**
 * The targets of a rule, in order. A member missing from the list (removed, outside the caller's reach, or the list
 * could not be read) has a `null` name, which the page words "Unknown member"; a member with no name shows its id-less
 * `null` too, never a crash.
 */
export function targetsOf(
  targetIds: readonly string[],
  members: readonly AssignmentSummaryMember[] | undefined,
): readonly TargetView[] {
  return targetIds.map((id) => ({
    id,
    name: members?.find(({ administratorId }) => administratorId === id)?.name ?? null,
  }));
}
