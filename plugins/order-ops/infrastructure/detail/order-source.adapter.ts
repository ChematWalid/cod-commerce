import { CodOrderReader } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { OrderSource, OrderSourceReader } from '../../domain/ports/order-detail.port';

/** {@link OrderSourceReader} on intake's `cod_order` row (D4306), in the caller's transaction. */
@Injectable()
export class CodOrderSources implements OrderSourceReader {
  constructor(private readonly reader: CodOrderReader) {}

  async sourceOf(scope: TenantScope, codOrderId: string): Promise<OrderSource | null> {
    const source = await this.reader.sourceOf(scope, codOrderId);
    // shortcut: `cod_order` has no `isMasked` until P9.S1 (quota masking), read the column there.
    return source === null ? null : { ...source, isMasked: false };
  }
}
