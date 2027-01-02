import { DISTRIBUTION_ROUTES as R, DISTRIBUTION_DEFAULTS, type PermissionKey } from '@cod/shared';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';

/**
 * The registry of every distribution handler (D4417): its route, the permission its guard asks, and what another
 * business gets back. The coverage test checks it against the decorators; the integration tests call each one.
 */

/**
 * `not-found`: another business's id is 404 with `notFound`. `each-not-found`: a bulk answers 200 with that order
 * alone `not-found`. `own-only`: the call names no id of a business.
 */
export type ForeignOutcome = 'not-found' | 'each-not-found' | 'own-only';

/** One REST route. */
export interface RouteEntry {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly route: string;
  readonly access: PermissionKey;
  readonly foreign: ForeignOutcome;
  readonly notFound?: string;
  /** A body a writer would send; a rule body names `targetId` as its one target. */
  readonly body?: (targetId: string) => Readonly<Record<string, unknown>>;
}

const VIEW = 'orders.view';
const SETTINGS = 'store.settings.edit';

/** A valid rule draft aimed at `targetId`. */
export const ruleBody = (targetId: string, name = 'Algiers'): Readonly<Record<string, unknown>> => ({
  name,
  enabled: true,
  conditions: { wilayaCodes: ['16'] },
  targetIds: [targetId],
});

const ruleUpdate = (targetId: string): Readonly<Record<string, unknown>> => ({
  ...ruleBody(targetId),
  expectedUpdatedAt: new Date(0).toISOString(),
});

/** Every REST route the plugin's controllers declare. */
export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  { method: 'GET', route: R.settings, access: VIEW, foreign: 'own-only' },
  {
    method: 'PUT',
    route: R.settings,
    access: SETTINGS,
    foreign: 'own-only',
    body: () => ({ ...DISTRIBUTION_DEFAULTS, expectedUpdatedAt: null }),
  },
  { method: 'GET', route: R.summary, access: 'team.members.view', foreign: 'own-only' },
  { method: 'GET', route: R.rules, access: VIEW, foreign: 'own-only' },
  { method: 'POST', route: R.rules, access: SETTINGS, foreign: 'own-only', body: ruleBody },
  { method: 'PUT', route: R.rulesReorder, access: SETTINGS, foreign: 'own-only', body: () => ({ ids: [] }) },
  {
    method: 'PUT',
    route: R.rule,
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.RULE_NOT_FOUND,
    body: ruleUpdate,
  },
  {
    method: 'PATCH',
    route: R.rule,
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.RULE_NOT_FOUND,
    body: () => ({ enabled: false }),
  },
  { method: 'DELETE', route: R.rule, access: SETTINGS, foreign: 'not-found', notFound: C.RULE_NOT_FOUND },
  { method: 'POST', route: R.assignee, access: 'orders.edit', foreign: 'each-not-found' },
];

export const routeKey = (entry: RouteEntry): string => `${entry.method} ${entry.route}`;
