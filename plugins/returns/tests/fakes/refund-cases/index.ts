import { ACCEPTED } from './accepted';
import type { RefundCase } from './case';
import { CORRECTED } from './corrected';
import { EXCHANGES } from './exchanges';
import { FOUND } from './found';
import { ORDINARY } from './ordinary';
import { REPEATED } from './repeated';
import { TOGETHER } from './together';

export { REFUSED_GOODS_PROCESSED_FIRST } from './accepted';
export { CAME_BACK_INSTEAD, EXCHANGE_OF_ORDER_NEVER_DELIVERED, WRONG_DELIVERY } from './corrected';
export { MISSING_UNIT_FOUND } from './found';
export { GOODS_COME_BACK, ONE_OF_TWO_RETURNS_REVERSED, PACK_IN_TWO_RETURNS } from './ordinary';
export { caseDay, type CaseOrder, type CaseReturn, type Goods, type RefundCase, type RefundStep } from './case';

export const REFUND_CASES: readonly RefundCase[] = [
  ...EXCHANGES,
  ...ORDINARY,
  ...ACCEPTED,
  ...TOGETHER,
  ...REPEATED,
  ...FOUND,
  ...CORRECTED,
];
