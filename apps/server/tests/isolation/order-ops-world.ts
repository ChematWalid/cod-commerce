import { DISTRIBUTION_ROUTES, IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { randomUUID } from 'node:crypto';
import { aVariant, type IntakeWorldPorts, placeIn } from './intake-world';
import { fieldOf, type IsolationHttp, type MatrixRequest } from './http';
import { ownChannel } from './matrix';
import { ORDER_OPS_BUYER_PHONES, type OrderOpsWorld } from './order-ops-rows';
import type { BusinessWorld } from './world-types';

export { ORDER_OPS_WORLDS, orderOpsFingerprints, orderOpsOf, type OrderOpsWorld } from './order-ops-rows';

/** What a seeded order costs; each business's buyer is distinct, so a read across businesses shows. */
const PRICES = { A: 3_500, B: 4_200 } as const;
/** A manual discount well under either order's goods (D4303). */
const DISCOUNT_AMOUNT = 100;

/** The owner's REST call on the first store; the parsed JSON body of a 2xx answer. */
async function ownerRest(
  http: IsolationHttp,
  business: BusinessWorld,
  call: Pick<MatrixRequest, 'method' | 'path' | 'body' | 'headers'>,
): Promise<Record<string, unknown>> {
  const exchange = await http.send({ ...call, caller: business.owner, channel: ownChannel(business) });
  if (exchange.status >= 300) {
    throw new Error(`${business.label} ${call.method} ${call.path}: HTTP ${String(exchange.status)}`);
  }
  return exchange.body as Record<string, unknown>;
}

/**
 * Seeds `business`'s order-ops rows as its owner on its first store: a variant on that store, a pending order the
 * storefront places for it (the intake kit the P3 intake matrix uses), a cancel reason, a custom status, the order
 * settings, a comment on the order, a custom order field with its value on the order, a manual discount on it (D4303) and a keyed duplicate of it (D4300), an export of the store and an assignment rule aimed at the owner (P4.S4); each fills one order-ops or distribution tenant table.
 *
 * @throws Error when a call fails.
 */
export async function seedOrderOps(
  http: IsolationHttp,
  ports: IntakeWorldPorts,
  business: BusinessWorld,
): Promise<OrderOpsWorld> {
  const { label } = business;
  const store = business.stores[0];
  const ctx = await ports
    .app()
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: store.channelToken });
  const variantId = await aVariant(ports.app(), Number(ctx.channelId), `Sweep${label}`, PRICES[label]);
  const accepted = await placeIn(
    ports,
    {
      label,
      businessId: business.businessId,
      storeId: store.id,
      channelToken: store.channelToken,
      ownerEmail: business.owner.email,
      variantId,
    },
    { phone: ORDER_OPS_BUYER_PHONES[label] },
  );
  const reasonName = `Kept reason ${label} ${business.businessId}`;
  const statusName = `Kept status ${label} ${business.businessId}`;
  const commentBody = `Kept comment ${label} ${business.businessId}`;
  const reason = await ownerRest(http, business, {
    method: 'POST',
    path: '/cancel-reasons',
    body: { name: reasonName, color: 'red' },
  });
  const status = await ownerRest(http, business, {
    method: 'POST',
    path: '/custom-status',
    body: { name: statusName, color: 'blue' },
  });
  await ownerRest(http, business, {
    method: 'PUT',
    path: '/order-settings',
    body: { requireCancelReason: false, useLabelStatuses: true },
  });
  const comment = await ownerRest(http, business, {
    method: 'POST',
    path: `/orders/${accepted.id}/comments`,
    body: { body: commentBody },
  });
  const fieldKey = `kept_field_${label.toLowerCase()}`;
  const fieldLabel = `Kept field ${label} ${business.businessId}`;
  const fieldValue = `Kept value ${label} ${business.businessId}`;
  await ownerRest(http, business, {
    method: 'PUT',
    path: '/orders/custom-field-definitions',
    body: {
      fields: [
        { key: fieldKey, label: { ar: fieldLabel, en: fieldLabel }, kind: 'text', required: true, active: true },
      ],
    },
  });
  await ownerRest(http, business, {
    method: 'PATCH',
    path: `/orders/${accepted.id}/custom-fields`,
    body: { values: { [fieldKey]: fieldValue } },
  });
  const detail = await ownerRest(http, business, { method: 'GET', path: `/orders/${accepted.id}/detail` });
  const { total } = detail['totals'] as { total: number };
  const discounted = await ownerRest(http, business, {
    method: 'POST',
    path: `/orders/${accepted.id}/discounts`,
    body: { amount: DISCOUNT_AMOUNT, note: `Kept discount ${label}`, expectedTotal: total },
  });
  const prefill = await ownerRest(http, business, { method: 'GET', path: `/orders/${accepted.id}/duplicate-prefill` });
  await ownerRest(http, business, {
    method: 'POST',
    path: `/orders/${accepted.id}/duplicate`,
    body: { orderClient: prefill['client'], orderItems: prefill['items'] },
    headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() },
  });
  const ruleName = `Kept rule ${label} ${business.businessId}`;
  const rule = await ownerRest(http, business, {
    method: 'POST',
    path: DISTRIBUTION_ROUTES.rules,
    body: {
      name: ruleName,
      enabled: true,
      conditions: { wilayaCodes: ['16'] },
      targetIds: [business.owner.administratorId],
    },
  });
  const exported = await ownerRest(http, business, {
    method: 'POST',
    path: '/orders/export',
    body: { storeId: store.id, scope: 'all', template: 'everything', format: 'csv' },
  });
  return {
    orderId: accepted.id,
    exportId: String(exported['id']),
    reasonId: String(reason['id']),
    reasonName,
    statusId: String(status['id']),
    statusName,
    commentId: String(comment['id']),
    commentBody,
    fieldKey,
    fieldLabel,
    fieldValue,
    discountId: String((discounted['discount'] as Record<string, unknown>)['id']),
    ruleId: String(rule['id']),
    ruleName,
  };
}

/**
 * What `business`'s owner sees of its order-ops rows: the order, its timeline and comments, the reasons, statuses and
 * settings. The matrix's writes run in both directions, so each business's snapshot must read the same after it.
 */
export async function orderOpsSnapshotOf(http: IsolationHttp, business: BusinessWorld, orderId: string) {
  const read = async (path: string): Promise<unknown> => {
    const exchange = await http.send({ method: 'GET', path, caller: business.owner, channel: ownChannel(business) });
    return exchange.body;
  };
  const order = fieldOf(
    await http.graphql(
      business.owner,
      `query ($id: String!) { codOrderTimeline(id: $id) { statusHistory { status } events { kind from to commentId } } }`,
      { id: orderId },
      ownChannel(business),
    ),
    'codOrderTimeline',
  );
  return {
    order,
    comments: await read(`/orders/${orderId}/comments`),
    reasons: await read('/cancel-reasons'),
    statuses: await read('/custom-status'),
    settings: await read('/order-settings'),
    customFields: await read(`/orders/${orderId}/custom-fields`),
    customFieldDefinitions: await read('/orders/custom-field-definitions'),
    assignmentRules: await read(DISTRIBUTION_ROUTES.rules),
    assignmentSettings: await read(DISTRIBUTION_ROUTES.settings),
  };
}
