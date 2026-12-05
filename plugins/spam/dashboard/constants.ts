import type { PermissionKey } from '@cod/shared';

/** The key that shows the review actions (Not spam, Discard, block); the server checks it again (D4510). */
export const MANAGE_SPAM_KEY: PermissionKey = 'orders.spam.manage';

/** The key that opens the rules (read-only without the manage key); the server checks it again. */
export const VIEW_SPAM_KEY: PermissionKey = 'orders.spam.view';

/** Query key prefix of every spam read; a write invalidates it whole, so the counts and lists agree. */
export const SPAM_QUERY_KEY = ['spam'] as const;

/** The store settings page of the spam protection (the shell's `settings.spam` leaf), below `/stores/<store>/`. */
export const SPAM_SETTINGS_PATH = 'settings/spam';

/** The rule builder's pages, below `/stores/<store>/`: not sidebar leaves (D4609). */
export const NEW_RULE_PATH = 'settings/spam-rules/new';
export const ruleEditorPathOf = (ruleId: string): string => `settings/spam-rules/${ruleId}`;

/** The search parameter that starts the builder from a ready-made rule. */
export const TEMPLATE_SEARCH_PARAM = 'template';

/** The stock switch, radio and checkbox are 16-18 px: these classes bring each to the 24 px WCAG 2.2 target (2.5.8). */
export const SWITCH_TARGET = 'min-h-6';
export const RADIO_TARGET = 'size-6 [&_span]:size-3';
export const CHECKBOX_TARGET = 'size-6';

/** Page and block ids, so later sessions can add blocks. */
export const RULE_PAGE_ID = 'spam-rule-page';
export const RULES_BLOCK_ID = 'spam-rules';
/** The hints panel of the rule page (P4.S6 Task 5). */
export const RULE_HINTS_SLOT_ID = 'spam-rule-hints';
export const RULE_HINTS_TEST_ID = 'spam-rule-hints-result';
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
export const RULES_LIST_TEST_ID = 'spam-rules-list';
export const RULES_NEW_TEST_ID = 'spam-rules-new';
export const RULE_ROW_TEST_ID = 'spam-rule-row';
export const RULE_NAME_TEST_ID = 'spam-rule-name';
export const RULE_CONDITION_TEST_ID = 'spam-rule-condition';
export const RULE_ADD_CONDITION_TEST_ID = 'spam-rule-add-condition';
export const RULE_SAVE_TEST_ID = 'spam-rule-save';
export const RULE_DISCARD_TEST_ID = 'spam-rule-discard';
export const RULE_BAR_TEST_ID = 'spam-rule-unsaved-bar';
