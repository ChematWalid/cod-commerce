import type { PermissionKey } from '@cod/shared';

export const SIMULATOR_PERMISSIONS = {
  view: 'finance.study.view',
  manage: 'finance.study.manage',
  delete: 'finance.study.delete',
} as const satisfies Record<string, PermissionKey>;
