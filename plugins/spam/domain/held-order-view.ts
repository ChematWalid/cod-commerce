import {
  cartLineOf,
  type HeldOrderLine,
  type HeldOrderRecord,
  type HeldOrderView,
  type HoldReason,
  maskPhone,
  type PackedUnits,
} from '@cod/shared';

export type RuleNames = ReadonlyMap<string, string>;

export interface HeldNames {
  readonly rules: RuleNames;
  readonly goodsOf: (variantId: string) => string | null;
}

function namedReason(reason: HoldReason, ruleNames: RuleNames): HoldReason {
  const ruleId = reason.code === 'RULE' ? reason.params?.['ruleId'] : undefined;
  const ruleName = typeof ruleId === 'string' ? ruleNames.get(ruleId) : undefined;
  return ruleName === undefined ? reason : { ...reason, params: { ...reason.params, ruleName } };
}

const linesOf = ({ draft }: HeldOrderRecord) => draft.orderItems.map(cartLineOf);

export const heldVariantIdsOf = (record: HeldOrderRecord): readonly string[] => [
  ...new Set(
    linesOf(record).flatMap(({ variantId, contents }) => [
      variantId,
      ...(contents ?? []).map((packed) => packed.variantId),
    ]),
  ),
];

function heldLinesOf(record: HeldOrderRecord, { goodsOf }: HeldNames): HeldOrderLine[] {
  const named = ({ variantId, quantity }: PackedUnits) => ({ variantId, label: goodsOf(variantId), quantity });
  return linesOf(record).map((line) => ({ ...named(line), contents: line.contents?.map(named) ?? null }));
}

export function heldOrderViewOf(record: HeldOrderRecord, seesPhone: boolean, names: HeldNames): HeldOrderView {
  const { orderClient } = record.draft;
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
    items: heldLinesOf(record, names),
    total: record.total,
    reasons: record.reasons.map((reason) => namedReason(reason, names.rules)),
    device: record.device,
  };
}
