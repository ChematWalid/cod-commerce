import type { PermissionKey } from '@cod/shared';

/** The key that shows the review actions (Not spam, Discard, block); the server checks it again (D4510). */
export const MANAGE_SPAM_KEY: PermissionKey = 'orders.spam.manage';

/** Query key prefix of every spam read; a write invalidates it whole, so the counts and lists agree. */
export const SPAM_QUERY_KEY = ['spam'] as const;

/** The store settings page of the spam protection (the shell's `settings.spam` leaf), below `/stores/<store>/`. */
export const SPAM_SETTINGS_PATH = 'settings/spam';

/** Page and block ids, so later sessions can add blocks. */
export const HELD_PAGE_ID = 'spam-held-page';
export const HELD_BLOCK_ID = 'spam-held-list';
export const SETTINGS_PAGE_ID = 'spam-settings-page';

/** Test ids for the browser tests and the evidence script. */
export const HELD_LIST_TEST_ID = 'spam-held-list';
export const HELD_EMPTY_TEST_ID = 'spam-held-empty';
export const HELD_DEVICES_TEST_ID = 'spam-held-devices';
export const DISCARD_ALL_TEST_ID = 'spam-discard-all';
export const SETTINGS_LEVEL_TEST_ID = 'spam-settings-level';
export const SETTINGS_SAVE_TEST_ID = 'spam-settings-save';
