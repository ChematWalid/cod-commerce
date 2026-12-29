import { applyDecorators } from '@nestjs/common';
import { Check, Index } from 'typeorm';

export const PayoutConstraints = applyDecorators(
  Check('CHK_cod_order_payout_state', `"payoutState" IN ('paid', 'withdrawn')`),
  Index('cod_order_held_cash', ['businessId', 'carrierAccountId', 'id'], {
    where: `"payoutState" IS NULL AND ("deliveredAt" IS NOT NULL OR "returnedCash" IS NOT NULL)`,
  }),
);
