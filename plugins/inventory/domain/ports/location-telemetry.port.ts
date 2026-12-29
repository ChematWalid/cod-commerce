import type { ConsolidateStockBody, TransferStockBody } from '@cod/shared';

interface Moved {
  readonly businessId: string;
  readonly storeId: string;
}

export abstract class LocationTelemetry {
  abstract transfer(
    body: TransferStockBody,
    work: () => Promise<Moved & { readonly outcome: 'moved' | 'repeated' }>,
  ): Promise<void>;

  abstract consolidate(
    body: ConsolidateStockBody,
    work: () => Promise<Moved & { readonly left: number }>,
  ): Promise<{ readonly left: number }>;
}
