import type {
  ACTIVITY_ENTITY_TYPES,
  ActivityAction,
  CancelReasonActivityDiff,
  CustomStatusActivityDiff,
  OrderSettingsActivityDiff,
  TenantScope,
} from '@cod/shared';

/** What every settings activity row says: the action and a short summary; the actor and origin come from the call. */
interface SettingsActivityBase {
  readonly action: ActivityAction;
  readonly summary: string;
}

/** One settings write as the business activity log records it: names of changed fields only, never values. */
export type SettingsActivity = SettingsActivityBase &
  (
    | { readonly entityType: typeof ACTIVITY_ENTITY_TYPES.CANCEL_REASON; readonly diff: CancelReasonActivityDiff }
    | { readonly entityType: typeof ACTIVITY_ENTITY_TYPES.CUSTOM_STATUS; readonly diff: CustomStatusActivityDiff }
    | { readonly entityType: typeof ACTIVITY_ENTITY_TYPES.ORDER_SETTINGS; readonly diff: OrderSettingsActivityDiff }
  );

/** The business activity log (M6, D4113), written in the caller's transaction: the row commits with the write. */
export interface SettingsActivityPort {
  record(scope: TenantScope, activity: SettingsActivity): Promise<void>;
}
