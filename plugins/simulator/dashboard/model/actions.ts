import type { PermissionKey } from '@cod/shared';

const VIEW: PermissionKey = 'finance.study.view';
const MANAGE: PermissionKey = 'finance.study.manage';
const DELETE: PermissionKey = 'finance.study.delete';

export interface StudyActions {
  readonly save: boolean;
  readonly duplicate: boolean;
  readonly remove: boolean;
}

export const actionsFor = (held: ReadonlySet<string>): StudyActions => ({
  save: held.has(MANAGE),
  duplicate: held.has(VIEW) && held.has(MANAGE),
  remove: held.has(DELETE),
});
