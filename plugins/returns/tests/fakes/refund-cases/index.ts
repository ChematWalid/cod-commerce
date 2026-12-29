import { ACCEPTED } from './accepted';
import type { RefundCase } from './case';
import { CORRECTED } from './corrected';
import { EXCHANGES } from './exchanges';
import { FOUND } from './found';
import { ORDINARY } from './ordinary';
import { REPEATED } from './repeated';
import { TOGETHER } from './together';

export { caseDay, type CaseOrder, type CaseReturn, type Goods, type RefundStep } from './case';

export const REFUND_CASES: readonly RefundCase[] = [
  ...EXCHANGES,
  ...ORDINARY,
  ...ACCEPTED,
  ...TOGETHER,
  ...REPEATED,
  ...FOUND,
  ...CORRECTED,
];
