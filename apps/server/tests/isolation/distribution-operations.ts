import { DISTRIBUTION_DEFAULTS, DISTRIBUTION_ROUTES as R } from '@cod/shared';
import type { SweptRoute } from './endpoint-sweep';
import { type IsolationCase, ownerRest } from './matrix';
import { type OrderOpsTarget, orderOpsOf } from './order-ops-rows';
import type { BusinessWorld } from './world-types';

/**
 * The order distribution endpoints (plugins/distribution, P4.S4 Task 5), swept with order-ops' (they share its world,
 * which seeds one assignment rule per business, m4): a rule route names the victim's rule, so another business's is 404
 * before anything is read or written; the settings, summary and rule list name no id (their own business only).
 */

const RULE_NOT_FOUND = 'distribution.assignment-rule-not-found';
const RULE_ENTITY = 'assignment rule';
const SETTINGS_ENTITY = 'assignment settings';

type Route = SweptRoute<OrderOpsTarget>;

const notFound = { kind: 'status', status: 404, code: RULE_NOT_FOUND } as const;
/** A valid rule: another business's rule id is 404 before its target is checked. */
const RULE_BODY = { name: 'Taken over', enabled: true, conditions: { wilayaCodes: ['16'] }, targetIds: ['1'] };
const RULE_UPDATE = { ...RULE_BODY, expectedUpdatedAt: new Date(0).toISOString() };
const own = (method: Route['method'], route: string, entity: Route['entity'], body?: Route['body']): Route => ({
  method,
  route,
  entity,
  path: () => route,
  ...(body === undefined ? {} : { body }),
});
const ruleUrl = (t: OrderOpsTarget): string => R.rule.replace(':id', t.ruleId);

export const DISTRIBUTION_SWEPT_ROUTES: readonly Route[] = [
  own('GET', R.settings, SETTINGS_ENTITY),
  own('PUT', R.settings, SETTINGS_ENTITY, () => ({ ...DISTRIBUTION_DEFAULTS, expectedUpdatedAt: null })),
  own('GET', R.summary, SETTINGS_ENTITY),
  own('GET', R.rules, RULE_ENTITY),
  own('POST', R.rules, RULE_ENTITY, () => RULE_BODY),
  own('PUT', R.rulesReorder, RULE_ENTITY, (t) => ({ ids: [t.ruleId] })),
  { method: 'PUT', route: R.rule, entity: RULE_ENTITY, path: ruleUrl, body: () => RULE_UPDATE, foreign: notFound },
  {
    method: 'PATCH',
    route: R.rule,
    entity: RULE_ENTITY,
    path: ruleUrl,
    body: () => ({ enabled: false }),
    foreign: notFound,
  },
  { method: 'DELETE', route: R.rule, entity: RULE_ENTITY, path: ruleUrl, foreign: notFound },
  // Task 6: another business's order is a not-found row, never assigned (D4416).
  {
    method: 'POST',
    route: R.assignee,
    entity: 'order assignee',
    path: () => R.assignee,
    body: (t) => ({ orderIds: [t.orderId], assigneeId: null }),
    foreign: { kind: 'each-outcome', outcome: 'not-found' },
  },
];

const ownRule = (a: BusinessWorld): string[] => [orderOpsOf(a).ruleId, orderOpsOf(a).ruleName];

/** A's own rule list holds A's rule only, never B's. */
export const DISTRIBUTION_OWN_CASES: readonly IsolationCase[] = [
  {
    id: 'orderOps.get-/orders/assignment-rules.own',
    entity: RULE_ENTITY,
    endpoint: `GET ${R.rules}`,
    access: 'list',
    title: "A's owner lists A's assignment rules over REST: A's only, never B's",
    request: (a) => ownerRest(a, 'GET', R.rules),
    expect: { kind: 'own', mustInclude: ownRule },
    reverse: true,
  },
];
