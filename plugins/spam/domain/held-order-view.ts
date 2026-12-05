import { type HeldOrderRecord, type HeldOrderView, type HoldReason, maskPhone } from '@cod/shared';

/** The names of a store's rules, by id; a rule deleted since the hold has none. */
export type RuleNames = ReadonlyMap<string, string>;

/** The `RULE` reasons name their rule while it exists; every other reason is served as it is. */
function namedReason(reason: HoldReason, ruleNames: RuleNames): HoldReason {
  const ruleId = reason.code === 'RULE' ? reason.params?.['ruleId'] : undefined;
  const ruleName = typeof ruleId === 'string' ? ruleNames.get(ruleId) : undefined;
  return ruleName === undefined ? reason : { ...reason, params: { ...reason.params, ruleName } };
}

/**
 * A held submit as the held list sends it: the buyer's name, phone, wilaya and commune, the lines, total, reasons and
 * device. The phone is masked unless `seesPhone` (D4510): the server masks, the dashboard never gets the full number.
 */
export function heldOrderViewOf(
  record: HeldOrderRecord,
  seesPhone: boolean,
  ruleNames: RuleNames = new Map(),
): HeldOrderView {
  const { orderClient, orderItems } = record.draft;
  return {
    id: record.id,
    storeId: record.storeId,
    createdAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
    customer: {
      name: orderClient.name,
      phone: seesPhone ? orderClient.phone : maskPhone(orderClient.phone),
      provinceCode: orderClient.provinceCode,
      townOns: orderClient.townOns,
    },
    items: orderItems.map(({ variantId, quantity }) => ({ variantId, quantity })),
    total: record.total,
    reasons: record.reasons.map((reason) => namedReason(reason, ruleNames)),
    device: record.device,
  };
}
