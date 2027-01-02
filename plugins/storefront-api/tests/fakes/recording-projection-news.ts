import type { OperationContext } from '../../domain/ports/operation-context';
import type { ProjectionNewsPort } from '../../domain/ports/projection-news.port';
import type { StoreScope } from '../../domain/store-scope';

export class RecordingProjectionNews implements ProjectionNewsPort {
  readonly told: { readonly ctx: OperationContext; readonly scope: StoreScope }[] = [];

  rowsChanged(ctx: OperationContext, scope: StoreScope): Promise<void> {
    this.told.push({ ctx, scope });
    return Promise.resolve();
  }
}
