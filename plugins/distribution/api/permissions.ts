import type { PermissionKey } from '@cod/shared';

/**
 * The catalog keys distribution's handlers require (D4401): no new key. Settings and rules are read with
 * `orders.view` and written with `store.settings.edit` held on every live store (the settings gate checks the rest);
 * the summary names members and their loads, so it needs `team.members.view` (its reach adds `orders.view-all`, D4424).
 */
export const DISTRIBUTION_PERMISSIONS = {
  view: 'orders.view',
  settingsEdit: 'store.settings.edit',
  membersView: 'team.members.view',
  /** Manual assign; the reach adds `orders.view-all` on each order's store (R1). */
  edit: 'orders.edit',
} as const satisfies Record<string, PermissionKey>;
