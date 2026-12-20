import { CodOrderAssignmentReader, CodOrderAssignmentWriter } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  AssigneeChange,
  AssignmentOrderFacts,
  AssignOutcome,
} from '../domain/ports/assignment-orders.port';
import type { ReclaimCandidate, ReclaimMark, ReclaimOrders } from '../domain/ports/reclaim.port';

/** {@link ReclaimOrders} over intake's assignment reader and writer, the owners of `cod_order` (D4100, D4403). */
@Injectable()
export class IntakeAssignmentOrders implements ReclaimOrders {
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

  reclaimCandidates(scope: TenantScope, cutoff: Date, limit: number): Promise<readonly ReclaimCandidate[]> {
    return this.reader.reclaimCandidates(scope, cutoff, limit);
  }

  markReclaim(scope: TenantScope, codOrderId: string, mark: ReclaimMark): Promise<void> {
    return this.writer.markReclaim(scope, codOrderId, mark);
  }
}
