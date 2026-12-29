import type { Dues } from '../../domain/ports/dues.port';
import type { FinanceActivityLog } from '../../domain/ports/finance-activity.port';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { RefundSources } from '../../domain/ports/refund-sources.port';

export interface DuePorts {
  readonly dues: Dues;
  readonly sources: RefundSources;
  readonly ledger: Ledger;
  readonly keys: FinanceKeys;
  readonly activity: FinanceActivityLog;
}
