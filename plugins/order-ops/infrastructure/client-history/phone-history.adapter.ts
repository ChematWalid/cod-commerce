import { CodOrderReader } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  HistoryReach,
  PhoneHistory,
  PhoneHistorySource,
} from '../../application/client-history/client-history.service';

/** {@link PhoneHistorySource} on intake's `cod_order` read model (D4100, D4305), in the caller's transaction. */
@Injectable()
export class CodOrderPhoneHistory implements PhoneHistorySource {
  constructor(private readonly reader: CodOrderReader) {}

  async historyOf(
    scope: TenantScope,
    codOrderId: string,
    reach: HistoryReach,
    limit: number,
  ): Promise<PhoneHistory | null> {
    const history = await this.reader.phoneHistoryOf(scope, codOrderId, reach, limit);
    // shortcut: `cod_order` has no `isMasked` until P9.S1 (quota masking), read the column there.
    return history === null ? null : { ...history, isMasked: false };
  }
}
