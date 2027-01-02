import type { MoveToOptionBody } from '@cod/shared';

export interface OptionMove {
  readonly businessId: string;
  readonly storeId: string;
  readonly outcome: 'moved' | 'repeated';
}

export abstract class OptionMoveTelemetry {
  abstract moved(asked: MoveToOptionBody & { readonly itemId: string }, work: () => Promise<OptionMove>): Promise<void>;
}
