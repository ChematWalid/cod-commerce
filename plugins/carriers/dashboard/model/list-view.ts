import type { PermissionKey } from '@cod/shared';
import { DELETE_KEY, EDIT_KEY } from '../constants';

/** What a row's menu can do. */
export type AccountAction = 'edit' | 'rates' | 'delete';

const ACTION_KEYS: Readonly<Record<AccountAction, PermissionKey>> = {
  edit: EDIT_KEY,
  rates: EDIT_KEY,
  delete: DELETE_KEY,
};

/** The catalogue id of each menu entry. */
export const ACTION_LABEL_IDS: Readonly<Record<AccountAction, string>> = {
  edit: 'carriers.action-edit',
  rates: 'carriers.action-rates',
  delete: 'carriers.action-delete',
};

/** The menu entries the caller holds the permission of, in menu order (delete last). */
export const accountActionsOf = (held: ReadonlySet<string>): AccountAction[] =>
  (['edit', 'rates', 'delete'] as const).filter((action) => held.has(ACTION_KEYS[action]));
