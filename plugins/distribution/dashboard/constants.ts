import { DISTRIBUTION_ROUTES, type PermissionKey } from '@cod/shared';

/** The key that unlocks the page's writes; the server checks it again on every store (D4401). */
export const SETTINGS_EDIT_KEY: PermissionKey = 'store.settings.edit';

/** Query key prefix of every distribution read; a write invalidates it whole, so the blocks agree. */
export const DISTRIBUTION_QUERY_KEY = ['distribution'] as const;

export const SETTINGS_PATH = DISTRIBUTION_ROUTES.settings;
export const SUMMARY_PATH = DISTRIBUTION_ROUTES.summary;
export const RULES_PATH = DISTRIBUTION_ROUTES.rules;
export const RULES_REORDER_PATH = DISTRIBUTION_ROUTES.rulesReorder;

/** The server's code of a refusal, `distribution.<name>`; joined so the i18n scan does not take a code for a message id. */
const codeOf = (name: string): string => ['distribution', name].join('.');

/**
 * The refusal codes the page words itself. `dashboard/` may not import `domain/` (D92), so the names are repeated
 * here; the 409 and the 422 codes are the ones a person can act on.
 */
export const ERROR_CODES = {
  SETTINGS_INVALID: codeOf('assignment-settings-invalid'),
  RECLAIM_EXCEEDS_WEEK: codeOf('reclaim-exceeds-week'),
  OUTDATED: codeOf('outdated'),
  RULE_LIMIT: codeOf('assignment-rule-limit'),
  RULE_NOT_FOUND: codeOf('assignment-rule-not-found'),
  RULE_ORDER_MISMATCH: codeOf('assignment-rule-order-mismatch'),
  TARGET_UNKNOWN: codeOf('assignment-target-unknown'),
  STORE_UNKNOWN: codeOf('assignment-store-unknown'),
} as const;

/** The stock switch, radio and checkbox are 16-18 px: these classes bring each to the 24 px WCAG 2.2 target (2.5.8). */
export const SWITCH_TARGET = 'min-h-6';
export const RADIO_TARGET = 'size-6 [&_span]:size-3';
export const CHECKBOX_TARGET = 'size-6';

/** The weekday that 2024-01-07 fell on: `day` 0 = Sunday, as the settings number their week. */
export const SUNDAY_2024_UTC = Date.UTC(2024, 0, 7);
export const MS_PER_DAY = 86_400_000;

/**
 * The days in the order the page lists them: Saturday first, as an Algerian week runs.
 * shortcut: fixed to Algeria, move it to the business's locale data when another market opens.
 */
export const WEEK_DISPLAY_ORDER: readonly number[] = [6, 0, 1, 2, 3, 4, 5];

export const PAGE_ID = 'distribution-page';

/** Test ids for the browser tests and the evidence script. */
export const MODE_TEST_ID = 'distribution-mode';
export const SAVE_TEST_ID = 'distribution-save';
export const RULES_LIST_TEST_ID = 'distribution-rules';
export const RULE_ROW_TEST_ID = 'distribution-rule-row';
export const RULE_NEW_TEST_ID = 'distribution-rule-new';
export const RULE_SAVE_TEST_ID = 'distribution-rule-save';
export const LOAD_LIST_TEST_ID = 'distribution-load';
