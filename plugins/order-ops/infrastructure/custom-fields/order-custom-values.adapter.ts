import { CodOrderLocks, CodOrderProjector, CodOrderReader } from '@cod/plugin-order-intake';
import type { CustomFieldValues, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { OrderNotFoundError } from '../../domain/errors';
import type { OrderCustomValuesPort } from '../../domain/ports/custom-field-store.port';
import type { ActionOrder } from '../../domain/ports/order-actions.port';

/** {@link OrderCustomValuesPort} on intake's `cod_order.customFieldValues` (D4307), through its reader and projector. */
@Injectable()
export class OrderCustomValues implements OrderCustomValuesPort {
  constructor(
    private readonly reader: CodOrderReader,
    private readonly projector: CodOrderProjector,
    private readonly locks: CodOrderLocks,
  ) {}

  lock(scope: TenantScope, order: ActionOrder): Promise<void> {
    return this.locks.byIdAscending(scope, [order.id]);
  }

  read(scope: TenantScope, order: ActionOrder): Promise<CustomFieldValues> {
    return this.reader.customFieldValuesOf(scope, order.id);
  }

  async write(scope: TenantScope, order: ActionOrder, values: CustomFieldValues): Promise<void> {
    if (!(await this.projector.setCustomFieldValues(scope, order.id, values))) throw new OrderNotFoundError();
  }
}
