import type { CarrierAccountDetails, PermissionKey } from '@cod/shared';
import { DELETE_KEY, EDIT_KEY } from '../constants';
import { priceSyncStateOf } from './account-state';

/** What a row's menu can do. */
export type AccountAction = 'edit' | 'rates' | 'sync' | 'delete';

const ACTION_KEYS: Readonly<Record<AccountAction, PermissionKey>> = {
  edit: EDIT_KEY,
  rates: EDIT_KEY,
  sync: EDIT_KEY,
  delete: DELETE_KEY,
};

/** The catalogue id of each menu entry. */
export const ACTION_LABEL_IDS: Readonly<Record<AccountAction, string>> = {
  edit: 'carriers.action-edit',
  rates: 'carriers.action-rates',
  sync: 'carriers.action-sync-prices',
  delete: 'carriers.action-delete',
};

/** The menu entries the caller holds the permission of, in menu order (delete last); `sync` only where prices are read. */
export const accountActionsOf = (
  held: ReadonlySet<string>,
  account: Pick<CarrierAccountDetails, 'priceSync'>,
): AccountAction[] =>
  (['edit', 'rates', 'sync', 'delete'] as const).filter(
    (action) => held.has(ACTION_KEYS[action]) && (action !== 'sync' || priceSyncStateOf(account) !== null),
  );
