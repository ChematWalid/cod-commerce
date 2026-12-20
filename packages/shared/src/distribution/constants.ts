import { z } from 'zod';
import type { CodOrderState } from '../orders/status-map';
import limitsData from './limits.json';

/** How new orders are handed out (D4405): fewest open first, round robin, or left for a manager. */
export const ASSIGNMENT_MODES = ['evenly', 'in-turn', 'nobody'] as const;
/** One of the {@link ASSIGNMENT_MODES}. */
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number];

/** Whether the system or a person set an assignee. */
export const ASSIGNMENT_HOWS = ['auto', 'manual'] as const;
/** One of the {@link ASSIGNMENT_HOWS}. */
export type AssignmentHow = (typeof ASSIGNMENT_HOWS)[number];

/** Why an order sits with its assignee (D4418); the dashboard maps each to a translated phrase, never prose. */
export const ASSIGNMENT_REASONS = [
  'evenly',
  'in-turn',
  'rule',
  'product-manager',
  'creator',
  'manual',
  'unassigned',
  'reclaim',
  'reclaim-kept',
] as const;
/** One of the {@link ASSIGNMENT_REASONS}. */
export type AssignmentReason = (typeof ASSIGNMENT_REASONS)[number];

/** What a member's load row shows: can take orders now, full, paused (stopped receiving), or not active (D4408). */
export const ASSIGNEE_STATES = ['eligible', 'at-limit', 'paused', 'inactive'] as const;
/** One of the {@link ASSIGNEE_STATES}. */
export type AssigneeState = (typeof ASSIGNEE_STATES)[number];

/**
 * Open orders (D4402): the ones that count as an assignee's load. A held order has no `cod_order`; a spam-flagged one is
 * excluded by the reader. The index migration writes this literal, and a unit test checks they agree.
 */
export const OPEN_ORDER_STATES = ['Pending', 'Scheduled'] as const satisfies readonly CodOrderState[];

/** The one open state reclaim takes back: a `Scheduled` callback waits for its time (D4402). */
export const RECLAIMABLE_STATE = 'Pending' as const satisfies CodOrderState;

/** The REST routes (D4417); `reorder` is declared before `:id` in the controller. */
export const DISTRIBUTION_ROUTES = {
  assignee: '/orders/assignee',
  settings: '/orders/assignment-settings',
  summary: '/orders/assignment-settings/summary',
  rules: '/orders/assignment-rules',
  rulesReorder: '/orders/assignment-rules/reorder',
  rule: '/orders/assignment-rules/:id',
} as const;

const range = z.strictObject({ min: z.number().int().positive(), max: z.number().int().positive() });

/** The shape `limits.json` must have; checked when the module loads, so a bad edit fails fast (D4405). */
const limitsFileSchema = z.strictObject({
  reclaimMinutes: range,
  maxHops: range,
  rangesPerDay: z.number().int().positive(),
  rules: z.number().int().positive(),
  ruleNameMax: z.number().int().positive(),
  ruleTargets: range,
  ruleStores: z.number().int().positive(),
  ruleWilayas: z.number().int().positive(),
  ruleSources: z.number().int().positive(),
});

/** The caps of settings and rules, read from `limits.json` (data over constants). */
export const DISTRIBUTION_LIMITS = limitsFileSchema.parse(limitsData);
