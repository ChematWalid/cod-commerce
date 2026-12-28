import type { OperationContext } from './operation-context';

export interface StockLevelSeedRequest {
  readonly channelId: number;
  readonly stockLocationId: number;
  readonly afterVariantId: number;
}

export interface StockLevelSeedPage {
  readonly seeded: number;
  readonly lastVariantId: number | null;
}

export interface StockLevelSeedPort {
  blockNewVariantsUntilCommit(ctx: OperationContext, channelId: number): Promise<void>;
  seedPage(ctx: OperationContext, request: StockLevelSeedRequest): Promise<StockLevelSeedPage>;
}
