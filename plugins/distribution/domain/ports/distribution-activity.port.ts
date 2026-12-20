import type { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES, TenantScope } from '@cod/shared';

type Actions = typeof ACTIVITY_ACTIONS;

/** A settings save: the names of the changed fields, never their values. */
interface SettingsActivity {
  readonly action: Actions['ASSIGNMENT_SETTINGS_UPDATED'];
  readonly entityType: typeof ACTIVITY_ENTITY_TYPES.ASSIGNMENT_SETTINGS;
  readonly diff: { readonly changedFields: readonly string[] };
}

/** A rule write: which rule and its name (rbac's log shows the name), or the new order of every rule. */
interface RuleActivity {
  readonly action:
    | Actions['ASSIGNMENT_RULE_CREATED']
    | Actions['ASSIGNMENT_RULE_UPDATED']
    | Actions['ASSIGNMENT_RULE_DELETED']
    | Actions['ASSIGNMENT_RULE_REORDERED'];
  readonly entityType: typeof ACTIVITY_ENTITY_TYPES.ASSIGNMENT_RULE;
  /** The rule's id; the business's for a reorder, which names every rule. */
  readonly entityId: string;
  readonly diff: { readonly name: string } | { readonly ruleIds: readonly string[] };
}

/** One settings or rules write as the business activity log records it (D4417); the actor comes from the call. */
export type DistributionActivity = (SettingsActivity | RuleActivity) & { readonly summary: string };

/** The business activity log, written in the caller's transaction: the row commits with the write. */
export interface DistributionActivityLog {
  record(scope: TenantScope, activity: DistributionActivity): Promise<void>;
}
