import type { ProfitChangeView } from '@cod/shared';

export interface ToldChange extends Omit<ProfitChangeView, 'recordedAt' | 'orderNumber' | 'expenseName'> {
  readonly id: string;
  readonly occurredAt: Date;
}
