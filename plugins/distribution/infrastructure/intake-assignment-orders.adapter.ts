import { CodOrderAssignmentReader, CodOrderAssignmentWriter } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  AssigneeChange,
  AssignmentOrderFacts,
  AssignmentOrders,
  AssignOutcome,
} from '../domain/ports/assignment-orders.port';

/** {@link AssignmentOrders} over intake's assignment reader and writer, the owners of `cod_order` (D4100, D4403). */
@Injectable()
export class IntakeAssignmentOrders implements AssignmentOrders {
  constructor(
    private readonly reader: CodOrderAssignmentReader,
    private readonly writer: CodOrderAssignmentWriter,
  ) {}

  factsOf(
    scope: TenantScope,
    codOrderId: string,
    options: { readonly lock: boolean },
  ): Promise<AssignmentOrderFacts | undefined> {
    return this.reader.factsOf(scope, codOrderId, options);
  }

  openCountsByAssignee(scope: TenantScope, administratorIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return this.reader.openCountsByAssignee(scope, administratorIds);
  }

  assign(scope: TenantScope, codOrderId: string, change: AssigneeChange): Promise<AssignOutcome> {
    return this.writer.assign(scope, codOrderId, change);
  }
}
