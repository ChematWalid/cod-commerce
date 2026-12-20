import { CodOrderAssignmentReader } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { OrderAssignmentState, OrderAssignmentStates } from '../../domain/ports/order-detail.port';

/** {@link OrderAssignmentStates} over intake's assignment reader, the owner of `cod_order` (D4100, D4403). */
@Injectable()
export class CodOrderAssignmentStates implements OrderAssignmentStates {
  constructor(private readonly reader: CodOrderAssignmentReader) {}

  async stateOf(scope: TenantScope, codOrderId: string): Promise<OrderAssignmentState | null> {
    const facts = await this.reader.factsOf(scope, codOrderId, { lock: false });
    return facts === undefined ? null : { assignedAt: facts.assignedAt, hops: facts.hops, flagged: facts.flagged };
  }
}
