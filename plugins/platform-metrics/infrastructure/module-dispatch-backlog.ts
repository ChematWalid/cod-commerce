import { DISPATCH_BACKLOG_SOURCE, type DispatchBacklogSource } from '@cod/shared';
import { ModuleRef } from '@nestjs/core';

/**
 * {@link DispatchBacklogSource} over whatever module provides the shared {@link DISPATCH_BACKLOG_SOURCE} token
 * (carriers), looked up on each read, as for the spool.
 */
export class ModuleDispatchBacklog implements DispatchBacklogSource {
  constructor(private readonly modules: ModuleRef) {}

  oldestDispatchingAt(): Promise<Date | null> {
    return this.source().oldestDispatchingAt();
  }

  oldestOpenActionAt(): Promise<Date | null> {
    return this.source().oldestOpenActionAt();
  }

  parcelsInDoubt(): ReturnType<DispatchBacklogSource['parcelsInDoubt']> {
    return this.source().parcelsInDoubt();
  }

  parcelsNotAdopted(): Promise<number> {
    return this.source().parcelsNotAdopted();
  }

  parcelsOverdue(): ReturnType<DispatchBacklogSource['parcelsOverdue']> {
    return this.source().parcelsOverdue();
  }

  private source(): DispatchBacklogSource {
    return this.modules.get<DispatchBacklogSource>(DISPATCH_BACKLOG_SOURCE, { strict: false });
  }
}
