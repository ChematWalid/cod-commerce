import type { CarrierLock } from '../../domain/ports/carrier-lock.port';
import type { Charges } from '../../domain/ports/charges.port';
import type { Dues } from '../../domain/ports/dues.port';
import type { FinanceActivityLog } from '../../domain/ports/finance-activity.port';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { GoodsCosts } from '../../domain/ports/goods-costs.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { RefundSources } from '../../domain/ports/refund-sources.port';

export interface DuePorts {
  readonly dues: Dues;
  readonly sources: RefundSources;
  readonly costs: GoodsCosts;
  readonly lock: CarrierLock;
  readonly charges: Charges;
  readonly ledger: Ledger;
  readonly keys: FinanceKeys;
  readonly activity: FinanceActivityLog;
}
