import { Check } from 'typeorm';

const CHECKS: readonly (readonly [name: string, expression: string])[] = [
  ['CHK_cod_order_accepted_total', '"acceptedTotal" BETWEEN 0 AND "total"'],
  ['CHK_cod_order_returned_cash', '"returnedCash" BETWEEN 0 AND "total"'],
  [
    'CHK_cod_order_acceptance',
    `("acceptanceId" IS NOT NULL)::int = num_nonnulls("acceptedTotal", "returnedCash") + "keptEverything"::int`,
  ],
  [
    'CHK_cod_order_acceptance_version',
    '"acceptanceId" IS NULL OR "acceptanceVersion" IS NOT DISTINCT FROM "acceptanceId"',
  ],
  [
    'CHK_cod_order_accepted_delivered',
    `("acceptedTotal" IS NULL AND NOT "keptEverything") OR ("lostAt" IS NULL AND ("deliveredAt" IS NOT NULL OR ("status" = 'Delivered' AND "returnedAt" IS NULL)))`,
  ],
  [
    'CHK_cod_order_cash_came_back',
    `"returnedCash" IS NULL OR ("returnedAt" IS NOT NULL AND "deliveredAt" IS NULL AND "lostAt" IS NULL)`,
  ],
];

export const AcceptanceChecks: ClassDecorator = (entity) => {
  for (const [name, expression] of CHECKS) Check(name, expression)(entity);
};
