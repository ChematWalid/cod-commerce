import { sweepCases } from '../endpoint-sweep';
import { type IsolationCase, ownerGraphql, ownerRest } from '../matrix';
import { DISTRIBUTION_OWN_CASES } from '../distribution-operations';
import { ORDER_OPS_ENDPOINTS } from '../order-ops-operations';
import { ORDER_OPS_BUYER_PHONES, orderOpsOf } from '../order-ops-rows';
import type { BusinessWorld } from '../world-types';

/**
 * The order-ops cells (plugins/order-ops, P4.S1 and P4.S3 Task 9): every endpoint's sweep (B's order, reason, status and comment by id;
 * B's store token; a store-restricted member on the store it may not reach) and A's own lists holding A's rows only.
 * The owner-on-another-store family is left out: settings are the business's and an owner's orders reach across the
 * stores holding the permission (D4117), so A's second store token still reaches A's first-store order, by design.
 */

const OWNER_OTHER_STORE = 'owner-other-store';

const SWEPT: readonly IsolationCase[] = sweepCases(ORDER_OPS_ENDPOINTS).filter(
  (testCase) => !testCase.id.endsWith(`.${OWNER_OTHER_STORE}`),
);

/** The reason's, status's and comment's own values A's lists must hold: its ids, names and text. */
const ownReasons = (a: BusinessWorld): string[] => [orderOpsOf(a).reasonId, orderOpsOf(a).reasonName];
const ownStatuses = (a: BusinessWorld): string[] => [orderOpsOf(a).statusId, orderOpsOf(a).statusName];
const ownComments = (a: BusinessWorld): string[] => [orderOpsOf(a).commentId, orderOpsOf(a).commentBody];

const ownField = (a: BusinessWorld): string[] => [orderOpsOf(a).fieldKey, orderOpsOf(a).fieldLabel];
const ownFieldValue = (a: BusinessWorld): string[] => [orderOpsOf(a).fieldValue];

const OWN_LISTS: readonly IsolationCase[] = [
  {
    id: 'orderOps.get-/cancel-reasons.own',
    entity: 'cancel reason',
    endpoint: 'GET /cancel-reasons',
    access: 'list',
    title: "A's owner lists A's cancel reasons over REST: A's only, never B's",
    request: (a) => ownerRest(a, 'GET', '/cancel-reasons'),
    expect: { kind: 'own', mustInclude: ownReasons },
    reverse: true,
  },
  {
    id: 'orderOps.cancelReasons.own',
    entity: 'cancel reason',
    endpoint: 'cancelReasons',
    access: 'list',
    title: "A's owner lists A's cancel reasons over GraphQL: A's only, never B's",
    request: (a) => ownerGraphql(a, 'query { cancelReasons { id name } }'),
    expect: { kind: 'own', mustInclude: ownReasons },
    reverse: true,
  },
  {
    id: 'orderOps.get-/custom-status.own',
    entity: 'custom status',
    endpoint: 'GET /custom-status',
    access: 'list',
    title: "A's owner lists A's custom statuses over REST: A's only, never B's",
    request: (a) => ownerRest(a, 'GET', '/custom-status'),
    expect: { kind: 'own', mustInclude: ownStatuses },
    reverse: true,
  },
  {
    id: 'orderOps.customStatuses.own',
    entity: 'custom status',
    endpoint: 'customStatuses',
    access: 'list',
    title: "A's owner lists A's custom statuses over GraphQL: A's only, never B's",
    request: (a) => ownerGraphql(a, 'query { customStatuses { id name } }'),
    expect: { kind: 'own', mustInclude: ownStatuses },
    reverse: true,
  },
  {
    id: 'orderOps.get-/orders/:id/comments.own',
    entity: 'order comment',
    endpoint: 'GET /orders/:id/comments',
    access: 'list',
    title: "A's owner lists the comments of A's own order: A's comment, never B's",
    request: (a) => ownerRest(a, 'GET', `/orders/${orderOpsOf(a).orderId}/comments`),
    expect: { kind: 'own', mustInclude: ownComments },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderComments.own',
    entity: 'order comment',
    endpoint: 'codOrderComments',
    access: 'list',
    title: "A's owner lists the comments of A's own order over GraphQL: A's comment, never B's",
    request: (a) =>
      ownerGraphql(a, 'query ($id: String!) { codOrderComments(id: $id) { id body } }', { id: orderOpsOf(a).orderId }),
    expect: { kind: 'own', mustInclude: ownComments },
    reverse: true,
  },
  {
    id: 'orderOps.get-/orders/custom-field-definitions.own',
    entity: 'order custom field',
    endpoint: 'GET /orders/custom-field-definitions',
    access: 'list',
    title: "A's owner lists A's custom order fields over REST: A's only, never B's",
    request: (a) => ownerRest(a, 'GET', '/orders/custom-field-definitions'),
    expect: { kind: 'own', mustInclude: ownField },
    reverse: true,
  },
  {
    id: 'orderOps.orderCustomFieldDefinitions.own',
    entity: 'order custom field',
    endpoint: 'orderCustomFieldDefinitions',
    access: 'list',
    title: "A's owner lists A's custom order fields over GraphQL: A's only, never B's",
    request: (a) => ownerGraphql(a, 'query { orderCustomFieldDefinitions { id key label { ar en } } }'),
    expect: { kind: 'own', mustInclude: ownField },
    reverse: true,
  },
  {
    id: 'orderOps.get-/orders/:id/custom-fields.own',
    entity: 'order custom field',
    endpoint: 'GET /orders/:id/custom-fields',
    access: 'list',
    title: "A's owner reads the custom field values of A's own order: A's value, never B's",
    request: (a) => ownerRest(a, 'GET', `/orders/${orderOpsOf(a).orderId}/custom-fields`),
    expect: { kind: 'own', mustInclude: ownFieldValue },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderCustomFields.own',
    entity: 'order custom field',
    endpoint: 'codOrderCustomFields',
    access: 'list',
    title: "A's owner reads the custom field values of A's own order over GraphQL: A's value, never B's",
    request: (a) =>
      ownerGraphql(a, 'query ($id: String!) { codOrderCustomFields(id: $id) { values missingFields } }', {
        id: orderOpsOf(a).orderId,
      }),
    expect: { kind: 'own', mustInclude: ownFieldValue },
    reverse: true,
  },
];

/** A's own order in A's list; the counts name no row, so their cells check B's rows never show (P4.S2). */
const ownOrder = (a: BusinessWorld): string[] => [orderOpsOf(a).orderId];
const TABS = (): string[] => ['to-confirm'];

const OWN_ORDER_LISTS: readonly IsolationCase[] = [
  {
    id: 'orderOps.get-/orders.own',
    entity: 'cod order',
    endpoint: 'GET /orders',
    access: 'list',
    title: "A's owner lists A's orders over REST: A's only, never B's",
    request: (a) => ownerRest(a, 'GET', '/orders'),
    expect: { kind: 'own', mustInclude: ownOrder },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderList.own',
    entity: 'cod order',
    endpoint: 'codOrderList',
    access: 'list',
    title: "A's owner lists A's orders over GraphQL: A's only, never B's",
    request: (a) => ownerGraphql(a, 'query { codOrderList(query: {}) { items { id orderNumber } } }'),
    expect: { kind: 'own', mustInclude: ownOrder },
    reverse: true,
  },
  {
    id: 'orderOps.get-/orders/counts.own',
    entity: 'cod order',
    endpoint: 'GET /orders/counts',
    access: 'list',
    title: "A's owner reads A's order counts over REST: no row of B's shows",
    request: (a) => ownerRest(a, 'GET', '/orders/counts'),
    expect: { kind: 'own', mustInclude: TABS },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderCounts.own',
    entity: 'cod order',
    endpoint: 'codOrderCounts',
    access: 'list',
    title: "A's owner reads A's order counts over GraphQL: no row of B's shows",
    request: (a) => ownerGraphql(a, 'query { codOrderCounts(query: {}) { tab count capped } }'),
    expect: { kind: 'own', mustInclude: TABS },
    reverse: true,
  },
];

/** The private-bucket prefix of A's store's exports and of A's export file: the key always carries A's business. */
const exportsPrefix = (a: BusinessWorld): string[] => [`exports/b/${a.businessId}/s/${a.stores[0].id}/exports/`];
const exportFile = (a: BusinessWorld): string[] => [
  `exports/b/${a.businessId}/s/${a.stores[0].id}/exports/${orderOpsOf(a).exportId}/file`,
];
const EXPORT_BODY = { scope: 'all', template: 'everything', format: 'csv' } as const;
const exportBody = (a: BusinessWorld) => ({ ...EXPORT_BODY, storeId: a.stores[0].id });
const START_EXPORT = 'mutation ($input: JSON!) { startCodOrderExport(input: $input) { id status downloadUrl } }';

const OWN_EXPORTS: readonly IsolationCase[] = [
  {
    id: 'orderOps.get-/orders-search.victim-phone',
    entity: 'cod order',
    endpoint: 'GET /orders',
    access: 'list',
    title: "A's owner searches A's orders for B's buyer phone over REST: nothing of B's comes back",
    request: (a, b) => ownerRest(a, 'GET', `/orders?q=${ORDER_OPS_BUYER_PHONES[b.label]}`),
    expect: { kind: 'own', mustInclude: () => [] },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderList-search.victim-phone',
    entity: 'cod order',
    endpoint: 'codOrderList',
    access: 'list',
    title: "A's owner searches A's orders for B's buyer phone over GraphQL: nothing of B's comes back",
    request: (a, b) =>
      ownerGraphql(a, 'query ($query: JSON!) { codOrderList(query: $query) { items { id } } }', {
        query: { q: ORDER_OPS_BUYER_PHONES[b.label] },
      }),
    expect: { kind: 'own', mustInclude: () => [] },
    reverse: true,
  },
  {
    id: 'orderOps.post-/orders/export.own',
    entity: 'cod order',
    endpoint: 'POST /orders/export',
    access: 'write',
    title: "A's owner exports A's store over REST: the file key sits under A's business and store",
    request: (a) => ownerRest(a, 'POST', '/orders/export', exportBody(a)),
    expect: { kind: 'own', mustInclude: exportsPrefix },
    reverse: true,
  },
  {
    id: 'orderOps.startCodOrderExport.own',
    entity: 'cod order',
    endpoint: 'startCodOrderExport',
    access: 'write',
    title: "A's owner exports A's store over GraphQL: the file key sits under A's business and store",
    request: (a) => ownerGraphql(a, START_EXPORT, { input: exportBody(a) }),
    expect: { kind: 'own', mustInclude: exportsPrefix },
    reverse: true,
  },
  {
    id: 'orderOps.get-/orders/exports/:id.own',
    entity: 'cod order',
    endpoint: 'GET /orders/exports/:id',
    access: 'list',
    title: "A's owner reads A's own export over REST: its file key sits under A's business and store",
    request: (a) => ownerRest(a, 'GET', `/orders/exports/${orderOpsOf(a).exportId}`),
    expect: { kind: 'own', mustInclude: exportFile },
    reverse: true,
  },
  {
    id: 'orderOps.codOrderExport.own',
    entity: 'cod order',
    endpoint: 'codOrderExport',
    access: 'list',
    title: "A's owner reads A's own export over GraphQL: its file key sits under A's business and store",
    request: (a) =>
      ownerGraphql(a, 'query ($id: String!) { codOrderExport(id: $id) { id status downloadUrl } }', {
        id: orderOpsOf(a).exportId,
      }),
    expect: { kind: 'own', mustInclude: exportFile },
    reverse: true,
  },
];

export const ORDER_OPS_CASES: readonly IsolationCase[] = [
  ...SWEPT,
  ...OWN_LISTS,
  ...OWN_ORDER_LISTS,
  ...OWN_EXPORTS,
  ...DISTRIBUTION_OWN_CASES,
];
