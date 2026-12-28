import type { OperationContext } from './operation-context.port';

/** Which variants the store of `ctx`'s channel can still send, hidden ones included. */
export interface LiveVariantsPort {
  liveIdsAmong(ctx: OperationContext, variantIds: readonly string[]): Promise<ReadonlySet<string>>;
}
