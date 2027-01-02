import type { OperationContext } from './operation-context.port';

export interface LiveVariantsPort {
  liveIdsAmong(ctx: OperationContext, variantIds: readonly string[]): Promise<ReadonlySet<string>>;
  existingIdsAmong(ctx: OperationContext, variantIds: readonly string[]): Promise<ReadonlySet<string>>;
}
